import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  ANNOTATION_COLORS,
  STROKE_WIDTH_MAP,
  type Annotation,
  type MetadataFieldKey,
  type PinAnnotation,
  type PinMarkSession,
  type StrokeSize,
  type ThemeMode,
  type ToolType,
} from '../types/pinmark';
import {
  annotationHistoryReducer,
  createInitialHistoryState,
} from '../utils/annotationReducer';
import { renderToPngBlob } from '../utils/canvasRenderer';
import { generateMarkdownReport, slugifyFilename } from '../utils/markdownExporter';
import {
  buildUploadMetadata,
  createDefaultIncludedMetadata,
} from '../utils/metadataParser';
import { exportPdfReport } from '../utils/pdfExporter';
import {
  applyThemeToDocument,
  loadPreferences,
  savePreferences,
} from '../utils/preferences';
import {
  getSession,
  listSessions,
  parseImportedSessionJson,
  saveSession,
  serializeSessionToJson,
} from '../utils/sessionStorage';
import { CanvasStage } from './components/CanvasStage';
import { Sidebar } from './components/Sidebar';
import { ToastContainer, type ToastItem } from './components/Toast';
import { Toolbar } from './components/Toolbar';

function loadImageFromBlob(blob: Blob): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode screenshot image.'));
    };
    img.src = objectUrl;
  });
}

function createThumbnailFromImage(img: HTMLImageElement, maxWidth: number = 360): string {
  const scale = Math.min(1, maxWidth / Math.max(1, img.naturalWidth));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.min(260, Math.max(1, Math.round(img.naturalHeight * scale)));
  const cropSrcH = Math.min(img.naturalHeight, Math.round(h / scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(img, 0, 0, img.naturalWidth, cropSrcH, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.72);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function EditorApp() {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [pdfIncludeThumbnails, setPdfIncludeThumbnails] = useState(true);
  const [session, setSession] = useState<PinMarkSession | null>(null);
  const [baseImage, setBaseImage] = useState<HTMLImageElement | null>(null);
  const [loading, setLoading] = useState(true);

  const [history, dispatch] = useReducer(
    annotationHistoryReducer,
    undefined,
    () => createInitialHistoryState([]),
  );

  const [activeTool, setActiveTool] = useState<ToolType>('pin');
  const [activeColor, setActiveColor] = useState<string>(ANNOTATION_COLORS[0].value);
  const [strokeSize, setStrokeSize] = useState<StrokeSize>('M');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusPinId, setFocusPinId] = useState<string | null>(null);
  const [pulsePinRequest, setPulsePinRequest] = useState<{ id: string; nonce: number } | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [stageWidth, setStageWidth] = useState(960);
  const [zoomMode, setZoomMode] = useState<'fit' | 'custom'>('fit');
  const [customScale, setCustomScale] = useState(1);
  const [exportBusy, setExportBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const objectUrlRef = useRef<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  const pushToast = useCallback((message: string, variant: ToastItem['variant'] = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const mountSession = useCallback(async (loaded: PinMarkSession): Promise<PinMarkSession> => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    const { img, objectUrl } = await loadImageFromBlob(loaded.imageBlob);
    objectUrlRef.current = objectUrl;

    const normalized: PinMarkSession = {
      ...loaded,
      imageWidth: loaded.imageWidth || img.naturalWidth,
      imageHeight: loaded.imageHeight || img.naturalHeight,
      thumbnailDataUrl: loaded.thumbnailDataUrl || createThumbnailFromImage(img),
    };

    hydratedRef.current = false;
    setBaseImage(img);
    setSession(normalized);
    dispatch({ type: 'LOAD', annotations: normalized.annotations });
    setSelectedId(null);
    setZoomMode('fit');
    document.title = `${normalized.title || 'PinMark'} — PinMark Studio`;
    // Allow debounced auto-save after initial hydration settles
    requestAnimationFrame(() => {
      hydratedRef.current = true;
    });
    return normalized;
  }, []);

  // Load preferences & initial session from URL query
  useEffect(() => {
    (async () => {
      const prefs = await loadPreferences();
      setTheme(prefs.theme);
      setPdfIncludeThumbnails(prefs.pdfIncludeThumbnails);
      applyThemeToDocument(prefs.theme);

      const params = new URLSearchParams(window.location.search);
      const sessionId = params.get('session');
      const mode = params.get('mode');

      try {
        if (sessionId) {
          const found = await getSession(sessionId);
          if (found) {
            await mountSession(found);
          } else {
            pushToast('Requested report was not found in local storage.', 'error');
          }
        } else if (mode !== 'upload') {
          // Open most recent session if available
          const { items } = await listSessions();
          if (items.length > 0) {
            const latest = await getSession(items[0].id);
            if (latest) await mountSession(latest);
          }
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to load session.', 'error');
      } finally {
        setLoading(false);
      }
    })();

    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, [mountSession, pushToast]);

  // Debounced auto-save to IndexedDB whenever session fields or annotations change
  useEffect(() => {
    if (!session || !hydratedRef.current) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);

    const updatedSession: PinMarkSession = {
      ...session,
      annotations: history.present,
      updatedAt: Date.now(),
    };

    saveTimerRef.current = window.setTimeout(async () => {
      try {
        await saveSession(updatedSession);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to auto-save changes.', 'error');
      }
    }, 380);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [session, history.present, pushToast]);

  // Create a new local session from a dropped, pasted, or uploaded image file
  const handleUploadImageFile = useCallback(
    async (file: File) => {
      try {
        const blob = new Blob([await file.arrayBuffer()], { type: file.type || 'image/png' });
        const { img, objectUrl } = await loadImageFromBlob(blob);
        const width = img.naturalWidth;
        const height = img.naturalHeight;
        const thumbnailDataUrl = createThumbnailFromImage(img);
        URL.revokeObjectURL(objectUrl);

        const now = Date.now();
        const cleanTitle = file.name.replace(/\.[^.]+$/, '') || 'Pasted Screenshot';
        const newSession: PinMarkSession = {
          id: `up-${now}-${Math.random().toString(36).slice(2, 8)}`,
          createdAt: now,
          updatedAt: now,
          title: cleanTitle,
          summary: '',
          captureMode: 'upload',
          truncated: false,
          imageWidth: width,
          imageHeight: height,
          imageBlob: blob,
          thumbnailDataUrl,
          metadata: buildUploadMetadata(file.name || 'Clipboard Image', width, height),
          includedMetadataKeys: createDefaultIncludedMetadata(),
          annotations: [],
        };

        await saveSession(newSession);
        await mountSession(newSession);
        window.history.replaceState(null, '', `?session=${encodeURIComponent(newSession.id)}`);
        pushToast('Image loaded into PinMark Studio.', 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not open image file.', 'error');
      }
    },
    [mountSession, pushToast],
  );

  // Global clipboard image paste (Ctrl+V) when not typing inside inputs
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isEditableElement(e.target)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            void handleUploadImageFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleUploadImageFile]);

  // Global keyboard shortcuts (Tools, Undo/Redo, Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        if (isEditableElement(e.target)) return;
        e.preventDefault();
        if (e.shiftKey) dispatch({ type: 'REDO' });
        else dispatch({ type: 'UNDO' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        if (isEditableElement(e.target)) return;
        e.preventDefault();
        dispatch({ type: 'REDO' });
        return;
      }

      if (isEditableElement(e.target)) return;

      const key = e.key.toLowerCase();
      if (key === 'v') setActiveTool('select');
      else if (key === 'p') setActiveTool('pin');
      else if (key === 'a') setActiveTool('arrow');
      else if (key === 'r') setActiveTool('rect');
      else if (key === 'd') setActiveTool('freehand');
      else if (key === 'b') setActiveTool('blur');
      else if (key === 't') setActiveTool('text');
      else if (key === 'escape') {
        setSelectedId(null);
        setActiveTool('select');
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        dispatch({ type: 'DELETE', id: selectedId });
        setSelectedId(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId]);

  const fitScale = baseImage
    ? Math.min(1, Math.max(0.2, stageWidth / Math.max(1, baseImage.naturalWidth)))
    : 1;
  const effectiveScale = zoomMode === 'fit' ? fitScale : customScale;
  const zoomPercent = Math.round(effectiveScale * 100);

  const handleZoomIn = () => {
    const next = Math.min(3, Math.round((effectiveScale + 0.15) * 20) / 20);
    setZoomMode('custom');
    setCustomScale(next);
  };

  const handleZoomOut = () => {
    const next = Math.max(0.2, Math.round((effectiveScale - 0.15) * 20) / 20);
    setZoomMode('custom');
    setCustomScale(next);
  };

  const handleZoomFit = () => setZoomMode('fit');
  const handleZoom100 = () => {
    setZoomMode('custom');
    setCustomScale(1);
  };

  const handleToggleTheme = async () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyThemeToDocument(next);
    await savePreferences({ theme: next });
  };

  const handleTogglePdfThumbnails = async (val: boolean) => {
    setPdfIncludeThumbnails(val);
    await savePreferences({ pdfIncludeThumbnails: val });
  };

  const handleAddAnnotation = useCallback(
    (ann: Annotation, focusPinSidebar?: boolean) => {
      dispatch({ type: 'ADD', annotation: ann });
      if (focusPinSidebar && ann.type === 'pin') {
        setSidebarOpen(true);
        setFocusPinId(ann.id);
      }
    },
    [],
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, updater: (prev: Annotation) => Annotation, recordHistory: boolean = true) => {
      dispatch({ type: 'UPDATE', id, updater, recordHistory });
    },
    [],
  );

  const handleCommitHistorySnapshot = useCallback((previous: Annotation[]) => {
    dispatch({ type: 'COMMIT_SNAPSHOT', previous });
  }, []);

  const handleSelectPinCard = useCallback((pinId: string) => {
    setSelectedId(pinId);
    setPulsePinRequest({ id: pinId, nonce: Date.now() });
  }, []);

  const handleUpdatePin = useCallback(
    (pinId: string, patch: Partial<Pick<PinAnnotation, 'title' | 'description' | 'severity'>>) => {
      dispatch({
        type: 'UPDATE',
        id: pinId,
        updater: (prev) => (prev.type === 'pin' ? { ...prev, ...patch } : prev),
        recordHistory: false,
      });
    },
    [],
  );

  const handleDeleteAnnotation = useCallback((id: string) => {
    dispatch({ type: 'DELETE', id });
    setSelectedId((prev) => (prev === id ? null : prev));
  }, []);

  const getCurrentSessionSnapshot = (): PinMarkSession | null => {
    if (!session) return null;
    return {
      ...session,
      annotations: history.present,
      updatedAt: Date.now(),
    };
  };

  // Export handlers
  const handleCopyPng = async () => {
    if (!baseImage || !session) return;
    setExportBusy(true);
    try {
      const pngBlob = await renderToPngBlob(baseImage, history.present);
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('Image clipboard copy is not supported in this browser context.');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      pushToast('Annotated PNG copied to clipboard!', 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Clipboard copy failed — try Download PNG instead.',
        'error',
      );
    } finally {
      setExportBusy(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!baseImage || !session) return;
    setExportBusy(true);
    try {
      const pngBlob = await renderToPngBlob(baseImage, history.present);
      const filename = `${slugifyFilename(session.title)}-annotated.png`;
      triggerBlobDownload(pngBlob, filename);
      pushToast(`Downloaded ${filename}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'PNG export failed.', 'error');
    } finally {
      setExportBusy(false);
    }
  };

  const handleExportPdf = async () => {
    const snap = getCurrentSessionSnapshot();
    if (!snap || !baseImage) return;
    setExportBusy(true);
    try {
      const filename = await exportPdfReport(snap, baseImage, {
        includePinThumbnails: pdfIncludeThumbnails,
      });
      pushToast(`Exported PDF: ${filename}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'PDF export failed.', 'error');
    } finally {
      setExportBusy(false);
    }
  };

  const handleCopyMarkdown = async () => {
    const snap = getCurrentSessionSnapshot();
    if (!snap) return;
    try {
      const md = generateMarkdownReport(snap);
      await navigator.clipboard.writeText(md);
      pushToast('Markdown report copied to clipboard!', 'success');
    } catch {
      pushToast('Clipboard access denied. Use Download Markdown instead.', 'error');
    }
  };

  const handleDownloadMarkdown = () => {
    const snap = getCurrentSessionSnapshot();
    if (!snap) return;
    const md = generateMarkdownReport(snap);
    const filename = `${slugifyFilename(snap.title)}-report.md`;
    triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), filename);
    pushToast(`Downloaded ${filename}`, 'success');
  };

  const handleExportJson = async () => {
    const snap = getCurrentSessionSnapshot();
    if (!snap) return;
    setExportBusy(true);
    try {
      const jsonText = await serializeSessionToJson(snap);
      const filename = `${slugifyFilename(snap.title)}-session.json`;
      triggerBlobDownload(new Blob([jsonText], { type: 'application/json;charset=utf-8' }), filename);
      pushToast(`Exported portable session: ${filename}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Session JSON export failed.', 'error');
    } finally {
      setExportBusy(false);
    }
  };

  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const imported = parseImportedSessionJson(text);
      const normalized = await mountSession(imported);
      await saveSession(normalized);
      window.history.replaceState(null, '', `?session=${encodeURIComponent(normalized.id)}`);
      pushToast(`Imported session "${normalized.title}"`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not import session JSON.', 'error');
    }
  };

  const handleToggleMetadataKey = (key: MetadataFieldKey, included: boolean) => {
    setSession((prev) =>
      prev
        ? {
            ...prev,
            includedMetadataKeys: { ...prev.includedMetadataKeys, [key]: included },
          }
        : prev,
    );
  };

  const handleUpdateMetadataValue = (key: MetadataFieldKey, value: string) => {
    setSession((prev) =>
      prev
        ? {
            ...prev,
            metadata: { ...prev.metadata, [key]: value },
          }
        : prev,
    );
  };

  const handleStripUrlQueryParams = () => {
    if (!session) return;
    const rawUrl = session.metadata.url;
    let stripped = rawUrl.split('?')[0];
    try {
      const u = new URL(rawUrl);
      u.search = '';
      u.hash = '';
      stripped = u.toString();
    } catch {
      // Keep the plain string fallback for partially-typed or otherwise invalid URLs
    }
    setSession((prev) =>
      prev ? { ...prev, metadata: { ...prev.metadata, url: stripped } } : prev,
    );
    // Keep the toast outside the state updater so it fires exactly once (StrictMode-safe).
    pushToast('Stripped URL query parameters.', 'info');
  };

  const pins = useMemo(
    () => history.present.filter((a): a is PinAnnotation => a.type === 'pin'),
    [history.present],
  );

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden">
      {/* Hidden file pickers */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadImageFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportJsonFile(f);
          e.target.value = '';
        }}
      />

      <Toolbar
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        activeColor={activeColor}
        onSelectColor={setActiveColor}
        strokeSize={strokeSize}
        onSelectStrokeSize={setStrokeSize}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={() => dispatch({ type: 'UNDO' })}
        onRedo={() => dispatch({ type: 'REDO' })}
        hasSelection={Boolean(selectedId)}
        onDeleteSelected={() => {
          if (selectedId) handleDeleteAnnotation(selectedId);
        }}
        zoomPercent={zoomPercent}
        zoomMode={zoomMode}
        onZoomFit={handleZoomFit}
        onZoom100={handleZoom100}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        hasSession={Boolean(session && baseImage)}
        exportBusy={exportBusy}
        pdfIncludeThumbnails={pdfIncludeThumbnails}
        onTogglePdfThumbnails={handleTogglePdfThumbnails}
        onCopyPng={handleCopyPng}
        onDownloadPng={handleDownloadPng}
        onExportPdf={handleExportPdf}
        onCopyMarkdown={handleCopyMarkdown}
        onDownloadMarkdown={handleDownloadMarkdown}
        onExportJson={handleExportJson}
        onTriggerImportJson={() => jsonInputRef.current?.click()}
        onTriggerOpenImage={() => imageInputRef.current?.click()}
      />

      {loading ? (
        <div className="flex-1 flex items-center justify-center pm-stage text-[14px]" style={{ color: 'var(--pm-text-muted)' }}>
          Loading PinMark Studio...
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <CanvasStage
            baseImage={baseImage}
            annotations={history.present}
            activeTool={activeTool}
            activeColor={activeColor}
            strokeWidth={STROKE_WIDTH_MAP[strokeSize]}
            selectedId={selectedId}
            onSelectId={setSelectedId}
            onAddAnnotation={handleAddAnnotation}
            onUpdateAnnotation={handleUpdateAnnotation}
            onCommitHistorySnapshot={handleCommitHistorySnapshot}
            scale={effectiveScale}
            onStageWidthChange={setStageWidth}
            pulsePinRequest={pulsePinRequest}
            truncated={session?.truncated}
            truncationNote={session?.truncationNote}
            onUploadImageFile={(file) => void handleUploadImageFile(file)}
            onTriggerImportJson={() => jsonInputRef.current?.click()}
          />

          {sidebarOpen && session && (
            <Sidebar
              title={session.title}
              summary={session.summary}
              onChangeTitle={(val) => {
                setSession((prev) => (prev ? { ...prev, title: val } : prev));
                document.title = `${val || 'PinMark'} — PinMark Studio`;
              }}
              onChangeSummary={(val) =>
                setSession((prev) => (prev ? { ...prev, summary: val } : prev))
              }
              pins={pins}
              selectedId={selectedId}
              focusPinId={focusPinId}
              onFocusPinHandled={() => setFocusPinId(null)}
              onSelectPinCard={handleSelectPinCard}
              onUpdatePin={handleUpdatePin}
              onDeletePin={handleDeleteAnnotation}
              metadata={session.metadata}
              includedMetadataKeys={session.includedMetadataKeys}
              onToggleMetadataKey={handleToggleMetadataKey}
              onUpdateMetadataValue={handleUpdateMetadataValue}
              onStripUrlQueryParams={handleStripUrlQueryParams}
            />
          )}
        </div>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
