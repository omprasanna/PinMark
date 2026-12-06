import type { PageGeometry, RegionSelection, TechnicalMetadata } from '../types/pinmark';
import { getExtApi } from '../utils/browserApi';
import { buildTechnicalMetadata, type UserAgentBrand } from '../utils/metadataParser';

interface SavedStyleRecord {
  el: HTMLElement;
  visibility: string;
  priority: string;
}

interface ContentCaptureState {
  originalScrollX: number;
  originalScrollY: number;
  originalScrollBehavior: string;
  didPrepareFullCapture: boolean;
  neutralizedElements: SavedStyleRecord[];
  hostEl: HTMLDivElement | null;
  progressTextEl: HTMLSpanElement | null;
  cancelled: boolean;
}

const GUARD_KEY = '__PINMARK_CONTENT_READY_V1__';

function waitTwoFrames(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function collectPageGeometry(): PageGeometry {
  const docEl = document.documentElement;
  const body = document.body;
  const scrollWidth = Math.max(
    docEl?.scrollWidth ?? 0,
    body?.scrollWidth ?? 0,
    window.innerWidth,
  );
  const scrollHeight = Math.max(
    docEl?.scrollHeight ?? 0,
    body?.scrollHeight ?? 0,
    window.innerHeight,
  );
  return {
    scrollWidth,
    scrollHeight,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
    originalScrollX: window.scrollX || window.pageXOffset || 0,
    originalScrollY: window.scrollY || window.pageYOffset || 0,
  };
}

function collectTechnicalMetadata(): TechnicalMetadata {
  const imgs = Array.from(document.querySelectorAll('img'));
  const brokenImagesCount = imgs.filter(
    (img) => img.complete && img.naturalWidth === 0 && Boolean(img.getAttribute('src')),
  ).length;

  const viewportTag = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  const viewportMeta = viewportTag?.getAttribute('content') || 'Not set';

  const navData = (
    navigator as unknown as {
      userAgentData?: { brands?: UserAgentBrand[]; platform?: string };
    }
  ).userAgentData;

  return buildTechnicalMetadata({
    pageTitle: document.title,
    url: window.location.href,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    outerWidth: window.outerWidth,
    screenWidth: window.screen?.width ?? window.innerWidth,
    screenHeight: window.screen?.height ?? window.innerHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
    userAgent: navigator.userAgent,
    platform: navData?.platform,
    brands: navData?.brands,
    brokenImagesCount,
    viewportMeta,
  });
}

function createShadowHost(): { host: HTMLDivElement; shadow: ShadowRoot } {
  const host = document.createElement('div');
  host.setAttribute('data-pinmark-overlay', 'true');
  host.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;pointer-events:none;margin:0;padding:0;';
  const shadow = host.attachShadow({ mode: 'closed' });
  document.documentElement.appendChild(host);
  return { host, shadow };
}

function removeHost(state: ContentCaptureState): void {
  if (state.hostEl) {
    state.hostEl.remove();
    state.hostEl = null;
    state.progressTextEl = null;
  }
}

async function runCountdown(
  seconds: number,
  state: ContentCaptureState,
): Promise<{ ok: boolean; cancelled?: boolean }> {
  removeHost(state);
  state.cancelled = false;

  const { host, shadow } = createShadowHost();
  state.hostEl = host;

  const style = document.createElement('style');
  style.textContent = `
    .pill {
      position: fixed;
      top: 20px;
      right: 20px;
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.94);
      color: #f8fafc;
      font: 600 13px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(148, 163, 184, 0.25);
      backdrop-filter: blur(8px);
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 999px;
      background: #f43f5e;
      box-shadow: 0 0 0 4px rgba(244, 63, 94, 0.28);
    }
    .cancel {
      border: 1px solid rgba(148, 163, 184, 0.35);
      background: rgba(255, 255, 255, 0.08);
      color: #e2e8f0;
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 12px;
      cursor: pointer;
    }
    .cancel:hover {
      background: rgba(255, 255, 255, 0.16);
    }
  `;

  const pill = document.createElement('div');
  pill.className = 'pill';
  const dot = document.createElement('span');
  dot.className = 'dot';
  const label = document.createElement('span');
  label.textContent = `PinMark capturing in ${seconds}s...`;
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'cancel';
  cancelBtn.textContent = 'Cancel (Esc)';

  pill.append(dot, label, cancelBtn);
  shadow.append(style, pill);

  const onCancel = () => {
    state.cancelled = true;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      state.cancelled = true;
    }
  };

  cancelBtn.addEventListener('click', onCancel);
  window.addEventListener('keydown', onKeyDown, true);

  try {
    for (let remaining = seconds; remaining > 0; remaining--) {
      if (state.cancelled) {
        return { ok: false, cancelled: true };
      }
      label.textContent = `PinMark capturing in ${remaining}s...`;
      // Check cancellation in 100ms chunks for snappy Escape response
      for (let step = 0; step < 10; step++) {
        await sleep(100);
        if (state.cancelled) {
          return { ok: false, cancelled: true };
        }
      }
    }
  } finally {
    window.removeEventListener('keydown', onKeyDown, true);
    removeHost(state);
  }

  await waitTwoFrames();
  return { ok: true };
}

function runRegionSelection(
  state: ContentCaptureState,
): Promise<{ ok: boolean; cancelled?: boolean; region?: RegionSelection }> {
  removeHost(state);
  state.cancelled = false;

  return new Promise((resolve) => {
    const { host, shadow } = createShadowHost();
    host.style.pointerEvents = 'auto';
    state.hostEl = host;

    const style = document.createElement('style');
    style.textContent = `
      .backdrop {
        position: fixed;
        inset: 0;
        cursor: crosshair;
        background: rgba(15, 23, 42, 0.32);
        user-select: none;
        touch-action: none;
      }
      .banner {
        position: fixed;
        top: 18px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(15, 23, 42, 0.94);
        color: #f8fafc;
        padding: 8px 16px;
        border-radius: 999px;
        font: 600 13px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(148, 163, 184, 0.25);
        pointer-events: none;
      }
      .box {
        position: fixed;
        display: none;
        border: 2px solid #6366f1;
        background: rgba(99, 102, 241, 0.14);
        box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.42);
        pointer-events: none;
        box-sizing: border-box;
      }
      .dims {
        position: fixed;
        display: none;
        background: #4f46e5;
        color: #ffffff;
        padding: 3px 8px;
        border-radius: 6px;
        font: 600 12px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace;
        pointer-events: none;
        white-space: nowrap;
      }
    `;

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    const banner = document.createElement('div');
    banner.className = 'banner';
    banner.textContent = 'Drag to select capture region · Press Esc to cancel';
    const box = document.createElement('div');
    box.className = 'box';
    const dims = document.createElement('div');
    dims.className = 'dims';

    backdrop.append(banner, box, dims);
    shadow.append(style, backdrop);

    let startX = 0;
    let startY = 0;
    let dragging = false;

    const finish = async (result: { ok: boolean; cancelled?: boolean; region?: RegionSelection }) => {
      window.removeEventListener('keydown', onKeyDown, true);
      removeHost(state);
      await waitTwoFrames();
      resolve(result);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void finish({ ok: false, cancelled: true });
      }
    };

    backdrop.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      backdrop.style.background = 'transparent';
      box.style.display = 'block';
      dims.style.display = 'block';
      box.style.left = `${startX}px`;
      box.style.top = `${startY}px`;
      box.style.width = '0px';
      box.style.height = '0px';
      backdrop.setPointerCapture(e.pointerId);
    });

    backdrop.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);
      box.style.left = `${x}px`;
      box.style.top = `${y}px`;
      box.style.width = `${w}px`;
      box.style.height = `${h}px`;

      dims.textContent = `${Math.round(w)} × ${Math.round(h)} px`;
      dims.style.left = `${Math.min(window.innerWidth - 110, x)}px`;
      dims.style.top = `${Math.max(8, y - 28)}px`;
    });

    backdrop.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const width = Math.abs(e.clientX - startX);
      const height = Math.abs(e.clientY - startY);

      if (width < 8 || height < 8) {
        void finish({ ok: false, cancelled: true });
        return;
      }

      void finish({
        ok: true,
        region: {
          x,
          y,
          width,
          height,
          devicePixelRatio: window.devicePixelRatio || 1,
        },
      });
    });

    backdrop.addEventListener('pointercancel', () => {
      if (!dragging) return;
      dragging = false;
      void finish({ ok: false, cancelled: true });
    });

    window.addEventListener('keydown', onKeyDown, true);
  });
}

function mountProgressPill(state: ContentCaptureState, totalSteps: number): void {
  removeHost(state);
  const { host, shadow } = createShadowHost();
  state.hostEl = host;

  const style = document.createElement('style');
  style.textContent = `
    .pill {
      position: fixed;
      bottom: 20px;
      right: 20px;
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.94);
      color: #f8fafc;
      font: 600 13px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(148, 163, 184, 0.25);
    }
    .spinner {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(129, 140, 248, 0.35);
      border-top-color: #818cf8;
      border-radius: 999px;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    .cancel {
      border: 1px solid rgba(148, 163, 184, 0.35);
      background: rgba(255, 255, 255, 0.08);
      color: #e2e8f0;
      border-radius: 999px;
      padding: 3px 9px;
      font-size: 12px;
      cursor: pointer;
    }
    .cancel:hover {
      background: rgba(255, 255, 255, 0.16);
    }
  `;

  const pill = document.createElement('div');
  pill.className = 'pill';
  const spinner = document.createElement('span');
  spinner.className = 'spinner';
  const text = document.createElement('span');
  text.textContent = `Capturing 1 / ${totalSteps}...`;
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'cancel';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => {
    state.cancelled = true;
  });

  pill.append(spinner, text, cancelBtn);
  shadow.append(style, pill);
  state.progressTextEl = text;
}

/**
 * Neutralize `position: fixed` and `position: sticky` elements after frame 0 so floating navbars,
 * cookie banners, and chat widgets do not duplicate down the stitched full-page screenshot.
 * Uses rAF batching to avoid blocking the main thread on large DOMs.
 */
async function neutralizeFixedAndSticky(state: ContentCaptureState): Promise<void> {
  if (state.neutralizedElements.length > 0) return;

  const candidates: HTMLElement[] = [];
  const all = document.body ? document.body.querySelectorAll<HTMLElement>('*') : [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el === state.hostEl || el.hasAttribute('data-pinmark-overlay')) continue;
    const pos = window.getComputedStyle(el).position;
    if (pos === 'fixed' || pos === 'sticky') {
      candidates.push(el);
    }
  }

  const BATCH = 25;
  for (let i = 0; i < candidates.length; i += BATCH) {
    const slice = candidates.slice(i, i + BATCH);
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        for (const el of slice) {
          state.neutralizedElements.push({
            el,
            visibility: el.style.getPropertyValue('visibility'),
            priority: el.style.getPropertyPriority('visibility'),
          });
          el.style.setProperty('visibility', 'hidden', 'important');
        }
        resolve();
      });
    });
  }
}

async function restorePageState(state: ContentCaptureState): Promise<void> {
  removeHost(state);

  const BATCH = 25;
  for (let i = 0; i < state.neutralizedElements.length; i += BATCH) {
    const slice = state.neutralizedElements.slice(i, i + BATCH);
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        for (const rec of slice) {
          if (rec.visibility) {
            rec.el.style.setProperty('visibility', rec.visibility, rec.priority);
          } else {
            rec.el.style.removeProperty('visibility');
          }
        }
        resolve();
      });
    });
  }
  state.neutralizedElements = [];

  if (state.didPrepareFullCapture) {
    if (document.documentElement) {
      if (state.originalScrollBehavior) {
        document.documentElement.style.scrollBehavior = state.originalScrollBehavior;
      } else {
        document.documentElement.style.removeProperty('scroll-behavior');
      }
    }

    window.scrollTo({
      left: state.originalScrollX,
      top: state.originalScrollY,
      behavior: 'instant' as ScrollBehavior,
    });
    state.didPrepareFullCapture = false;
  }
}

function initContentScript(): void {
  const g = window as unknown as Record<string, unknown>;
  if (g[GUARD_KEY]) return;
  g[GUARD_KEY] = true;

  const state: ContentCaptureState = {
    originalScrollX: 0,
    originalScrollY: 0,
    originalScrollBehavior: '',
    didPrepareFullCapture: false,
    neutralizedElements: [],
    hostEl: null,
    progressTextEl: null,
    cancelled: false,
  };

  const ext = getExtApi();

  ext.runtime.onMessage.addListener((message: Record<string, unknown>, _sender, sendResponse) => {
    const type = String(message?.type || '');
    if (!type.startsWith('PINMARK_')) return undefined;

    (async () => {
      try {
        switch (type) {
          case 'PINMARK_PING':
            sendResponse({ ok: true });
            return;

          case 'PINMARK_GET_PAGE_INFO': {
            const geometry = collectPageGeometry();
            const metadata = collectTechnicalMetadata();
            sendResponse({ ok: true, geometry, metadata });
            return;
          }

          case 'PINMARK_COUNTDOWN': {
            const secs = Math.max(1, Math.min(10, Number(message.seconds) || 3));
            const res = await runCountdown(secs, state);
            sendResponse(res);
            return;
          }

          case 'PINMARK_SELECT_REGION': {
            const res = await runRegionSelection(state);
            sendResponse(res);
            return;
          }

          case 'PINMARK_PREPARE_FULL_CAPTURE': {
            const totalSteps = Math.max(1, Number(message.totalSteps) || 1);
            state.cancelled = false;
            state.didPrepareFullCapture = true;
            state.originalScrollX = window.scrollX || window.pageXOffset || 0;
            state.originalScrollY = window.scrollY || window.pageYOffset || 0;
            state.originalScrollBehavior = document.documentElement?.style.scrollBehavior || '';
            if (document.documentElement) {
              document.documentElement.style.setProperty('scroll-behavior', 'auto', 'important');
            }
            mountProgressPill(state, totalSteps);
            sendResponse({ ok: true });
            return;
          }

          case 'PINMARK_NEUTRALIZE_FIXED': {
            await neutralizeFixedAndSticky(state);
            await waitTwoFrames();
            sendResponse({ ok: true });
            return;
          }

          case 'PINMARK_SCROLL_TO': {
            if (state.cancelled) {
              sendResponse({ ok: false, cancelled: true });
              return;
            }
            const targetY = Number(message.y) || 0;
            const currentStep = Number(message.currentStep) || 1;
            const totalSteps = Number(message.totalSteps) || 1;

            if (state.progressTextEl) {
              state.progressTextEl.textContent = `Capturing ${currentStep} / ${totalSteps}...`;
            }

            window.scrollTo({
              left: state.originalScrollX,
              top: targetY,
              behavior: 'instant' as ScrollBehavior,
            });
            await waitTwoFrames();
            // Hide progress pill briefly so it never appears inside the captured PNG frame
            if (state.hostEl) {
              state.hostEl.style.display = 'none';
            }
            await waitTwoFrames();

            sendResponse({
              ok: true,
              actualScrollY: window.scrollY || window.pageYOffset || 0,
            });
            return;
          }

          case 'PINMARK_SHOW_PROGRESS': {
            if (state.hostEl) {
              state.hostEl.style.display = 'block';
            }
            if (state.progressTextEl && message.currentStep && message.totalSteps) {
              state.progressTextEl.textContent = `Capturing ${message.currentStep} / ${message.totalSteps}...`;
            }
            sendResponse({ ok: true, cancelled: state.cancelled });
            return;
          }

          case 'PINMARK_CLEANUP': {
            await restorePageState(state);
            sendResponse({ ok: true });
            return;
          }

          default:
            sendResponse({ ok: false, error: `Unknown message type: ${type}` });
        }
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();

    return true;
  });
}

initContentScript();
