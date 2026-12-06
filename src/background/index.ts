import type {
  CaptureMode,
  PageGeometry,
  PinMarkSession,
  RegionSelection,
  StartCaptureMessage,
  TechnicalMetadata,
} from '../types/pinmark';
import { getExtApi, isRestrictedUrl } from '../utils/browserApi';
import { createDefaultIncludedMetadata } from '../utils/metadataParser';
import {
  computeRegionCrop,
  computeScrollPlan,
  computeThrottleDelayMs,
  DEFAULT_MAX_PHYSICAL_HEIGHT,
  MIN_CAPTURE_INTERVAL_MS,
} from '../utils/scrollMath';
import { saveSession } from '../utils/sessionStorage';

const CAPTURE_LOCK_KEY = 'pinmark_capture_lock';
// Full-page capture can run up to ~200 slices at >=550ms each (~110s) plus stitching
// overhead, so the stale-lock TTL must comfortably exceed a legitimate capture.
const LOCK_TTL_MS = 5 * 60_000;

interface CaptureLockState {
  active: boolean;
  startedAt: number;
  tabId: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getSessionStorageArea(): Promise<chrome.storage.StorageArea> {
  const ext = getExtApi();
  if (ext.storage?.session) return ext.storage.session;
  return ext.storage.local;
}

// Serializes lock acquisition so two near-simultaneous capture requests cannot both read
// an empty lock and then both write themselves in (read-then-write race across awaits).
let captureLockQueue: Promise<unknown> = Promise.resolve();

function queueCaptureLockTask<T>(task: () => Promise<T>): Promise<T> {
  const next = captureLockQueue.then(task, task);
  captureLockQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function acquireCaptureLock(tabId: number): Promise<boolean> {
  return queueCaptureLockTask(async () => {
    const area = await getSessionStorageArea();
    const data = await area.get(CAPTURE_LOCK_KEY);
    const existing = data[CAPTURE_LOCK_KEY] as CaptureLockState | undefined;
    if (existing?.active && Date.now() - existing.startedAt < LOCK_TTL_MS) {
      return false;
    }
    await area.set({
      [CAPTURE_LOCK_KEY]: {
        active: true,
        startedAt: Date.now(),
        tabId,
      } satisfies CaptureLockState,
    });
    return true;
  });
}

async function releaseCaptureLock(): Promise<void> {
  try {
    const area = await getSessionStorageArea();
    await area.remove(CAPTURE_LOCK_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}

async function setBadge(text: string, color: string = '#4f46e5'): Promise<void> {
  try {
    const ext = getExtApi();
    await ext.action.setBadgeText({ text });
    if (text) {
      await ext.action.setBadgeBackgroundColor({ color });
    }
  } catch {
    // Ignore badge errors on browsers that restrict badge color calls
  }
}

async function ensureContentScript(tabId: number): Promise<void> {
  const ext = getExtApi();
  try {
    const ping = (await ext.tabs.sendMessage(tabId, { type: 'PINMARK_PING' })) as
      | { ok?: boolean }
      | undefined;
    if (ping?.ok) return;
  } catch {
    // Not yet injected; proceed with scripting.executeScript
  }

  await ext.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
  });
}

async function sendTabMessage<T = Record<string, unknown>>(
  tabId: number,
  payload: Record<string, unknown>,
): Promise<T> {
  const ext = getExtApi();
  return (await ext.tabs.sendMessage(tabId, payload)) as T;
}

async function dataUrlToBitmap(dataUrl: string): Promise<ImageBitmap> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return createImageBitmap(blob);
}

async function blobToDataUrlInWorker(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(binary)}`;
}

async function createPreviewThumbnail(
  source: OffscreenCanvas | ImageBitmap,
  maxWidth: number = 360,
): Promise<string> {
  const srcW = source.width;
  const srcH = source.height;
  const scale = Math.min(1, maxWidth / Math.max(1, srcW));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.min(260, Math.max(1, Math.round(srcH * scale)));

  const canvas = new OffscreenCanvas(targetW, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Capture top fold preview nicely without squashing very tall full-page screenshots
  const cropSrcH = Math.min(srcH, Math.round(targetH / scale));
  ctx.drawImage(source, 0, 0, srcW, cropSrcH, 0, 0, targetW, targetH);

  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
  return blobToDataUrlInWorker(blob);
}

async function captureFrameThrottled(
  windowId: number,
  lastCaptureRef: { ts: number },
): Promise<string> {
  const ext = getExtApi();
  const waitMs = computeThrottleDelayMs(lastCaptureRef.ts, Date.now(), MIN_CAPTURE_INTERVAL_MS);
  if (waitMs > 0) {
    await sleep(waitMs);
  }
  const dataUrl = await ext.tabs.captureVisibleTab(windowId, { format: 'png' });
  lastCaptureRef.ts = Date.now();
  return dataUrl;
}

async function flashErrorBadge(): Promise<void> {
  await setBadge('!', '#e11d48');
  await sleep(3000);
  await setBadge('');
}

async function runCaptureFlow(
  mode: Exclude<CaptureMode, 'upload'>,
  delaySec: 0 | 3 | 5,
  tabId: number,
  windowId: number,
  lockAlreadyAcquired: boolean = false,
): Promise<{ ok: boolean; cancelled?: boolean; error?: string }> {
  const ext = getExtApi();

  if (!lockAlreadyAcquired) {
    // Verify tab URL before locking
    const tab = await ext.tabs.get(tabId);
    const restrictedCheck = isRestrictedUrl(tab.url);
    if (restrictedCheck.restricted) {
      return { ok: false, error: restrictedCheck.reason };
    }

    const locked = await acquireCaptureLock(tabId);
    if (!locked) {
      return { ok: false, error: 'A capture is already in progress. Please wait for it to finish.' };
    }
  }

  let contentInjected = false;
  const lastCaptureRef = { ts: 0 };

  try {
    await setBadge('...', '#4f46e5');
    await ensureContentScript(tabId);
    contentInjected = true;

    // Optional countdown timer for hover menus, tooltips, and dropdowns
    if (delaySec > 0) {
      const cd = await sendTabMessage<{ ok: boolean; cancelled?: boolean }>(tabId, {
        type: 'PINMARK_COUNTDOWN',
        seconds: delaySec,
      });
      if (!cd?.ok) {
        return {
          ok: false,
          cancelled: Boolean(cd?.cancelled),
          error: cd?.cancelled ? 'Capture cancelled.' : 'Countdown failed.',
        };
      }
    }

    // Collect page geometry + environment metadata
    const pageInfo = await sendTabMessage<{
      ok: boolean;
      geometry?: PageGeometry;
      metadata?: TechnicalMetadata;
      error?: string;
    }>(tabId, { type: 'PINMARK_GET_PAGE_INFO' });

    if (!pageInfo?.ok || !pageInfo.geometry || !pageInfo.metadata) {
      return { ok: false, error: pageInfo?.error || 'Could not inspect active webpage.' };
    }

    const { geometry, metadata } = pageInfo;
    let finalBlob: Blob;
    let finalWidth = 0;
    let finalHeight = 0;
    let thumbnailDataUrl = '';
    let truncated = false;
    let truncationNote: string | undefined;

    if (mode === 'visible') {
      if (delaySec === 0) {
        // Ensure extension popup finishes closing before capturing the viewport
        await sleep(140);
      }
      const dataUrl = await captureFrameThrottled(windowId, lastCaptureRef);
      const res = await fetch(dataUrl);
      finalBlob = await res.blob();
      const bitmap = await createImageBitmap(finalBlob);
      finalWidth = bitmap.width;
      finalHeight = bitmap.height;
      thumbnailDataUrl = await createPreviewThumbnail(bitmap);
      bitmap.close();
    } else if (mode === 'region') {
      const sel = await sendTabMessage<{
        ok: boolean;
        cancelled?: boolean;
        region?: RegionSelection;
      }>(tabId, { type: 'PINMARK_SELECT_REGION' });

      if (!sel?.ok || !sel.region) {
        return {
          ok: false,
          cancelled: Boolean(sel?.cancelled),
          error: sel?.cancelled ? 'Region capture cancelled.' : 'Region selection failed.',
        };
      }

      const dataUrl = await captureFrameThrottled(windowId, lastCaptureRef);
      const bitmap = await dataUrlToBitmap(dataUrl);
      const effectiveDpr = bitmap.width / Math.max(1, geometry.innerWidth);
      const crop = computeRegionCrop(
        { ...sel.region, devicePixelRatio: effectiveDpr },
        bitmap.width,
        bitmap.height,
      );

      const canvas = new OffscreenCanvas(crop.sw, crop.sh);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        throw new Error('Unable to create OffscreenCanvas context for region crop.');
      }
      ctx.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
      bitmap.close();

      finalWidth = crop.sw;
      finalHeight = crop.sh;
      finalBlob = await canvas.convertToBlob({ type: 'image/png' });
      thumbnailDataUrl = await createPreviewThumbnail(canvas);
    } else {
      // Full-page scroll-and-stitch capture
      const plan = computeScrollPlan(geometry, DEFAULT_MAX_PHYSICAL_HEIGHT);
      truncated = plan.truncated;
      if (plan.truncated) {
        truncationNote = `Page height (${plan.originalCssHeight}px) exceeded the ${DEFAULT_MAX_PHYSICAL_HEIGHT}px physical canvas safety limit and was cleanly capped at ${plan.totalCssHeight}px CSS height.`;
      }

      await sendTabMessage(tabId, {
        type: 'PINMARK_PREPARE_FULL_CAPTURE',
        totalSteps: plan.slices.length,
      });

      let stitchedCanvas: OffscreenCanvas | null = null;
      let stitchedCtx: OffscreenCanvasRenderingContext2D | null = null;
      let actualScaleY = plan.devicePixelRatio;
      let actualScaleX = plan.devicePixelRatio;

      for (let i = 0; i < plan.slices.length; i++) {
        const slice = plan.slices[i];
        await setBadge(`${i + 1}/${plan.slices.length}`, '#4f46e5');

        // Neutralize fixed/sticky headers & widgets after frame 0
        if (i === 1) {
          await sendTabMessage(tabId, { type: 'PINMARK_NEUTRALIZE_FIXED' });
        }

        const scrollResp = await sendTabMessage<{
          ok: boolean;
          cancelled?: boolean;
          actualScrollY?: number;
        }>(tabId, {
          type: 'PINMARK_SCROLL_TO',
          y: slice.scrollY,
          currentStep: i + 1,
          totalSteps: plan.slices.length,
        });

        if (!scrollResp?.ok) {
          return {
            ok: false,
            cancelled: Boolean(scrollResp?.cancelled),
            error: scrollResp?.cancelled ? 'Capture cancelled.' : 'Scroll failed.',
          };
        }

        const frameDataUrl = await captureFrameThrottled(windowId, lastCaptureRef);
        const bitmap = await dataUrlToBitmap(frameDataUrl);

        if (!stitchedCanvas) {
          // Calibrate to real bitmap resolution (handles Windows 125%/150% fractional scaling cleanly)
          actualScaleX = bitmap.width / Math.max(1, geometry.innerWidth);
          actualScaleY = bitmap.height / Math.max(1, geometry.innerHeight);
          const canvasW = bitmap.width;
          const canvasH = Math.min(
            DEFAULT_MAX_PHYSICAL_HEIGHT,
            Math.max(bitmap.height, Math.round(plan.totalCssHeight * actualScaleY)),
          );
          stitchedCanvas = new OffscreenCanvas(canvasW, canvasH);
          stitchedCtx = stitchedCanvas.getContext('2d');
          if (!stitchedCtx) {
            bitmap.close();
            throw new Error('Could not acquire OffscreenCanvas context for stitching.');
          }
        }

        const actualY =
          typeof scrollResp.actualScrollY === 'number' ? scrollResp.actualScrollY : slice.scrollY;
        const effectiveCropTopCss = Math.max(0, slice.destYCss - actualY);
        const srcY = Math.min(bitmap.height - 1, Math.round(effectiveCropTopCss * actualScaleY));
        const desiredSrcH = Math.round(slice.sliceHeightCss * actualScaleY);
        const srcH = Math.max(1, Math.min(bitmap.height - srcY, desiredSrcH));
        const destY = Math.round(slice.destYCss * actualScaleY);
        const drawH = Math.min(srcH, stitchedCanvas.height - destY);

        if (stitchedCtx && drawH > 0) {
          stitchedCtx.drawImage(
            bitmap,
            0,
            srcY,
            Math.min(bitmap.width, Math.round(plan.totalCssWidth * actualScaleX) || bitmap.width),
            drawH,
            0,
            destY,
            stitchedCanvas.width,
            drawH,
          );
        }
        bitmap.close();

        if (i + 1 < plan.slices.length) {
          const prog = await sendTabMessage<{ cancelled?: boolean }>(tabId, {
            type: 'PINMARK_SHOW_PROGRESS',
            currentStep: i + 2,
            totalSteps: plan.slices.length,
          });
          if (prog?.cancelled) {
            return { ok: false, cancelled: true, error: 'Capture cancelled.' };
          }
        }
      }

      if (!stitchedCanvas) {
        throw new Error('No screenshot frames were captured.');
      }

      finalWidth = stitchedCanvas.width;
      finalHeight = stitchedCanvas.height;
      finalBlob = await stitchedCanvas.convertToBlob({ type: 'image/png' });
      thumbnailDataUrl = await createPreviewThumbnail(stitchedCanvas);
    }

    // Save session into local IndexedDB
    const now = Date.now();
    const sessionId = `pm-${now}-${Math.random().toString(36).slice(2, 8)}`;
    const session: PinMarkSession = {
      id: sessionId,
      createdAt: now,
      updatedAt: now,
      title: metadata.pageTitle || 'PinMark Report',
      summary: '',
      captureMode: mode,
      truncated,
      truncationNote,
      imageWidth: finalWidth,
      imageHeight: finalHeight,
      imageBlob: finalBlob,
      thumbnailDataUrl,
      metadata,
      includedMetadataKeys: createDefaultIncludedMetadata(),
      annotations: [],
    };

    await saveSession(session);

    // Open Annotation Editor in a new tab
    const editorUrl = ext.runtime.getURL(`editor.html?session=${encodeURIComponent(sessionId)}`);
    await ext.tabs.create({ url: editorUrl, active: true });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    if (contentInjected) {
      try {
        await sendTabMessage(tabId, { type: 'PINMARK_CLEANUP' });
      } catch {
        // Tab may have navigated or closed
      }
    }
    await setBadge('');
    await releaseCaptureLock();
  }
}

// Register top-level MV3 listeners synchronously (mandatory for SW wakeup replay)
const ext = getExtApi();

ext.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  const msg = message as Partial<StartCaptureMessage> | undefined;
  if (msg?.type === 'START_CAPTURE' && typeof msg.tabId === 'number' && typeof msg.windowId === 'number') {
    (async () => {
      try {
        const tab = await ext.tabs.get(msg.tabId!);
        const restrictedCheck = isRestrictedUrl(tab.url);
        if (restrictedCheck.restricted) {
          sendResponse({ ok: false, error: restrictedCheck.reason });
          return;
        }
        const locked = await acquireCaptureLock(msg.tabId!);
        if (!locked) {
          sendResponse({
            ok: false,
            error: 'A capture is already in progress. Please wait for it to finish.',
          });
          return;
        }
        // Acknowledge immediately once validated & locked so the popup can close cleanly
        sendResponse({ ok: true });
        const result = await runCaptureFlow(
          msg.mode || 'visible',
          msg.delaySec ?? 0,
          msg.tabId!,
          msg.windowId!,
          true,
        );
        if (!result.ok && !result.cancelled) {
          console.error('[PinMark] Capture failed:', result.error);
          await flashErrorBadge();
        }
      } catch (err) {
        await releaseCaptureLock();
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    return true;
  }
  return undefined;
});

if (ext.commands?.onCommand) {
  ext.commands.onCommand.addListener((command) => {
    (async () => {
      const [activeTab] = await ext.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id || typeof activeTab.windowId !== 'number') return;

      let result: { ok: boolean; cancelled?: boolean; error?: string } | undefined;
      if (command === 'capture-visible') {
        result = await runCaptureFlow('visible', 0, activeTab.id, activeTab.windowId);
      } else if (command === 'capture-full-page') {
        result = await runCaptureFlow('full', 0, activeTab.id, activeTab.windowId);
      }
      if (result && !result.ok && !result.cancelled) {
        console.error('[PinMark] Shortcut capture failed:', result.error);
        await flashErrorBadge();
      }
    })();
  });
}
