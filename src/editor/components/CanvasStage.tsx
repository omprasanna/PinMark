import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ImagePlus, Upload } from 'lucide-react';
import type {
  Annotation,
  ArrowAnnotation,
  BlurAnnotation,
  FreehandAnnotation,
  PinAnnotation,
  RectAnnotation,
  TextAnnotation,
  ToolType,
} from '../../types/pinmark';
import {
  getNextPinNumber,
  hitTestAnnotation,
  hitTestHandle,
  moveAnnotation,
  normalizeRect,
  resizeAnnotation,
  type HandleKind,
} from '../../utils/annotationReducer';
import { renderAnnotatedCanvas } from '../../utils/canvasRenderer';

interface CanvasStageProps {
  baseImage: HTMLImageElement | null;
  annotations: Annotation[];
  activeTool: ToolType;
  activeColor: string;
  strokeWidth: number;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onAddAnnotation: (ann: Annotation, focusPinSidebar?: boolean) => void;
  onUpdateAnnotation: (
    id: string,
    updater: (prev: Annotation) => Annotation,
    recordHistory?: boolean,
  ) => void;
  onCommitHistorySnapshot: (previous: Annotation[]) => void;
  scale: number;
  onStageWidthChange: (width: number) => void;
  pulsePinRequest: { id: string; nonce: number } | null;
  truncated?: boolean;
  truncationNote?: string;
  onUploadImageFile: (file: File) => void;
  onTriggerImportJson: () => void;
}

interface TextDraftState {
  id: string | null; // null = new text, string = editing existing
  x: number;
  y: number;
  value: string;
  color: string;
  fontSize: number;
}

type DragInteraction =
  | {
      kind: 'draw';
      draft: Annotation;
    }
  | {
      kind: 'move';
      id: string;
      lastX: number;
      lastY: number;
      moved: boolean;
      snapshotBefore: Annotation[];
    }
  | {
      kind: 'resize';
      id: string;
      handle: HandleKind;
      moved: boolean;
      snapshotBefore: Annotation[];
    };

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getHandleCursor(handle: HandleKind | null): string {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'n':
    case 's':
      return 'ns-resize';
    case 'e':
    case 'w':
      return 'ew-resize';
    case 'arrow-start':
    case 'arrow-end':
      return 'grab';
    default:
      return 'default';
  }
}

export function CanvasStage({
  baseImage,
  annotations,
  activeTool,
  activeColor,
  strokeWidth,
  selectedId,
  onSelectId,
  onAddAnnotation,
  onUpdateAnnotation,
  onCommitHistorySnapshot,
  scale,
  onStageWidthChange,
  pulsePinRequest,
  truncated,
  truncationNote,
  onUploadImageFile,
  onTriggerImportJson,
}: CanvasStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  // Prevents a text draft from being committed twice (e.g. Enter/unmount blur or
  // canvas pointerdown blur) before React applies `setTextDraft(null)`.
  const textCommitGuardRef = useRef(false);

  const [draftAnnotation, setDraftAnnotation] = useState<Annotation | null>(null);
  const [textDraft, setTextDraft] = useState<TextDraftState | null>(null);
  const [hoverCursor, setHoverCursor] = useState<string>('default');
  const [pulseState, setPulseState] = useState<{ id: string; progress: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const interactionRef = useRef<DragInteraction | null>(null);
  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;

  // Observe available stage width for "Fit Width" calculations
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      onStageWidthChange(Math.max(240, el.clientWidth - 48));
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onStageWidthChange]);

  // Smoothly scroll to & animate pulse ring on requested pin
  useEffect(() => {
    if (!pulsePinRequest || !baseImage) return;
    const targetPin = annotationsRef.current.find(
      (a): a is PinAnnotation => a.type === 'pin' && a.id === pulsePinRequest.id,
    );
    if (!targetPin) return;

    const container = containerRef.current;
    if (container) {
      const targetLeft = targetPin.x * scale - container.clientWidth / 2 + 24;
      const targetTop = targetPin.y * scale - container.clientHeight / 2 + 24;
      container.scrollTo({
        left: Math.max(0, targetLeft),
        top: Math.max(0, targetTop),
        behavior: 'smooth',
      });
    }

    let rafId = 0;
    const start = performance.now();
    const duration = 900;
    const tick = (now: number) => {
      const t = (now - start) / duration;
      if (t >= 1) {
        setPulseState(null);
        return;
      }
      setPulseState({ id: targetPin.id, progress: t });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [pulsePinRequest, baseImage, scale]);

  // Focus inline text input only when a new/existing text draft opens (not on every keystroke)
  const textDraftOpenKey = textDraft ? `${textDraft.id ?? 'new'}:${textDraft.x}:${textDraft.y}` : null;
  useEffect(() => {
    if (textDraftOpenKey) {
      // A fresh draft is open, so a new commit is allowed.
      textCommitGuardRef.current = false;
      requestAnimationFrame(() => textInputRef.current?.focus());
    }
  }, [textDraftOpenKey]);

  // Render screenshot + annotations + active draft onto HTML5 canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !baseImage) return;

    if (canvas.width !== baseImage.naturalWidth || canvas.height !== baseImage.naturalHeight) {
      canvas.width = baseImage.naturalWidth;
      canvas.height = baseImage.naturalHeight;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const listToRender = draftAnnotation ? [...annotations, draftAnnotation] : annotations;
    renderAnnotatedCanvas(ctx, baseImage, listToRender, {
      selectedId,
      showSelectionHandles: true,
      viewportScale: scale,
      pulsingPinId: pulseState?.id ?? null,
      pulseProgress: pulseState?.progress,
    });
  }, [baseImage, annotations, draftAnnotation, selectedId, scale, pulseState]);

  const toImageCoords = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
      const y = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
      return {
        x: Math.max(0, Math.min(canvas.width, x)),
        y: Math.max(0, Math.min(canvas.height, y)),
      };
    },
    [],
  );

  const commitTextDraft = useCallback(() => {
    if (!textDraft || textCommitGuardRef.current) return;
    textCommitGuardRef.current = true;
    const trimmed = textDraft.value.trim();
    if (textDraft.id) {
      if (trimmed) {
        onUpdateAnnotation(
          textDraft.id,
          (prev) => (prev.type === 'text' ? { ...prev, text: trimmed } : prev),
          true,
        );
      }
    } else if (trimmed) {
      const created: TextAnnotation = {
        id: makeId('txt'),
        type: 'text',
        x: textDraft.x,
        y: textDraft.y,
        text: trimmed,
        color: textDraft.color,
        strokeWidth,
        fontSize: textDraft.fontSize,
      };
      onAddAnnotation(created);
      onSelectId(created.id);
    }
    setTextDraft(null);
  }, [textDraft, onUpdateAnnotation, onAddAnnotation, onSelectId, strokeWidth]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!baseImage || e.button !== 0) return;
    if (textDraft) {
      commitTextDraft();
    }

    const { x, y } = toImageCoords(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (activeTool === 'select') {
      // Check resize/endpoint handles on currently selected annotation first
      if (selectedId) {
        const selected = annotations.find((a) => a.id === selectedId);
        if (selected) {
          const handle = hitTestHandle(selected, x, y, 12 / Math.max(0.25, scale));
          if (handle) {
            interactionRef.current = {
              kind: 'resize',
              id: selected.id,
              handle,
              moved: false,
              snapshotBefore: annotations,
            };
            return;
          }
        }
      }

      const hit = hitTestAnnotation(annotations, x, y, scale);
      if (hit) {
        onSelectId(hit.id);
        interactionRef.current = {
          kind: 'move',
          id: hit.id,
          lastX: x,
          lastY: y,
          moved: false,
          snapshotBefore: annotations,
        };
      } else {
        onSelectId(null);
      }
      return;
    }

    if (activeTool === 'pin') {
      const nextNum = getNextPinNumber(annotations);
      const pin: PinAnnotation = {
        id: makeId('pin'),
        type: 'pin',
        number: nextNum,
        x,
        y,
        color: activeColor,
        strokeWidth,
        title: '',
        description: '',
        severity: 'major',
      };
      onAddAnnotation(pin, true);
      onSelectId(pin.id);
      return;
    }

    if (activeTool === 'text') {
      setTextDraft({
        id: null,
        x,
        y,
        value: '',
        color: activeColor,
        fontSize: strokeWidth <= 2 ? 16 : strokeWidth <= 4 ? 20 : 26,
      });
      return;
    }

    let draft: Annotation;
    if (activeTool === 'arrow') {
      draft = {
        id: makeId('arr'),
        type: 'arrow',
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        color: activeColor,
        strokeWidth,
      } satisfies ArrowAnnotation;
    } else if (activeTool === 'rect') {
      draft = {
        id: makeId('rect'),
        type: 'rect',
        x,
        y,
        width: 0,
        height: 0,
        color: activeColor,
        strokeWidth,
      } satisfies RectAnnotation;
    } else if (activeTool === 'blur') {
      draft = {
        id: makeId('blur'),
        type: 'blur',
        x,
        y,
        width: 0,
        height: 0,
        color: '#64748b',
        strokeWidth: 2,
        pixelSize: strokeWidth <= 2 ? 10 : strokeWidth <= 4 ? 15 : 22,
      } satisfies BlurAnnotation;
    } else {
      draft = {
        id: makeId('pen'),
        type: 'freehand',
        points: [{ x, y }],
        color: activeColor,
        strokeWidth,
      } satisfies FreehandAnnotation;
    }

    interactionRef.current = { kind: 'draw', draft };
    setDraftAnnotation(draft);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!baseImage) return;
    const { x, y } = toImageCoords(e.clientX, e.clientY);
    const active = interactionRef.current;

    if (!active) {
      if (activeTool !== 'select') {
        setHoverCursor(activeTool === 'text' ? 'text' : 'crosshair');
        return;
      }
      if (selectedId) {
        const selected = annotations.find((a) => a.id === selectedId);
        if (selected) {
          const handle = hitTestHandle(selected, x, y, 12 / Math.max(0.25, scale));
          if (handle) {
            setHoverCursor(getHandleCursor(handle));
            return;
          }
        }
      }
      const hit = hitTestAnnotation(annotations, x, y, scale);
      setHoverCursor(hit ? 'move' : 'default');
      return;
    }

    if (active.kind === 'move') {
      const dx = x - active.lastX;
      const dy = y - active.lastY;
      if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) {
        active.moved = true;
        active.lastX = x;
        active.lastY = y;
        onUpdateAnnotation(active.id, (prev) => moveAnnotation(prev, dx, dy), false);
      }
      return;
    }

    if (active.kind === 'resize') {
      active.moved = true;
      onUpdateAnnotation(
        active.id,
        (prev) => resizeAnnotation(prev, active.handle, x, y),
        false,
      );
      return;
    }

    if (active.kind === 'draw') {
      const d = active.draft;
      let updated: Annotation = d;
      if (d.type === 'arrow') {
        updated = { ...d, x2: x, y2: y };
      } else if (d.type === 'rect' || d.type === 'blur') {
        updated = { ...d, width: x - d.x, height: y - d.y };
      } else if (d.type === 'freehand') {
        const prevPt = d.points[d.points.length - 1];
        if (!prevPt || Math.hypot(x - prevPt.x, y - prevPt.y) >= 2) {
          updated = { ...d, points: [...d.points, { x, y }] };
        }
      }
      active.draft = updated;
      setDraftAnnotation(updated);
    }
  };

  const handlePointerUp = () => {
    const active = interactionRef.current;
    interactionRef.current = null;
    if (!active) return;

    if (active.kind === 'move' || active.kind === 'resize') {
      if (active.moved) {
        onCommitHistorySnapshot(active.snapshotBefore);
      }
      return;
    }

    if (active.kind === 'draw') {
      const d = active.draft;
      setDraftAnnotation(null);

      if (d.type === 'arrow') {
        if (Math.hypot(d.x2 - d.x1, d.y2 - d.y1) < 8) return;
        onAddAnnotation(d);
        onSelectId(d.id);
      } else if (d.type === 'rect' || d.type === 'blur') {
        const norm = normalizeRect(d.x, d.y, d.width, d.height);
        if (norm.width < 8 || norm.height < 8) return;
        const normalized = { ...d, ...norm };
        onAddAnnotation(normalized);
        onSelectId(normalized.id);
      } else if (d.type === 'freehand') {
        if (d.points.length < 3) return;
        onAddAnnotation(d);
        onSelectId(d.id);
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!baseImage) return;
    const { x, y } = toImageCoords(e.clientX, e.clientY);
    const hit = hitTestAnnotation(annotations, x, y, scale);
    if (hit && hit.type === 'text') {
      setTextDraft({
        id: hit.id,
        x: hit.x,
        y: hit.y,
        value: hit.text,
        color: hit.color,
        fontSize: hit.fontSize,
      });
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onUploadImageFile(file);
    }
  };

  const displayW = baseImage ? Math.round(baseImage.naturalWidth * scale) : 0;
  const displayH = baseImage ? Math.round(baseImage.naturalHeight * scale) : 0;

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDragOver(false);
        }
      }}
      onDrop={handleDrop}
      className="relative flex-1 overflow-auto pm-stage flex flex-col"
    >
      {/* Truncation Warning Banner */}
      {truncated && truncationNote && (
        <div
          role="alert"
          className="sticky top-0 left-0 right-0 z-20 flex items-center gap-2 px-4 py-2 text-[12px] border-b"
          style={{
            backgroundColor: 'var(--pm-warn-bg)',
            borderColor: 'var(--pm-warn-border)',
            color: 'var(--pm-warn-text)',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{truncationNote}</span>
        </div>
      )}

      {/* Drag-over overlay */}
      {isDragOver && (
        <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-indigo-950/55 backdrop-blur-xs">
          <div className="px-6 py-4 rounded-2xl border-2 border-dashed border-indigo-400 bg-slate-900/90 text-white font-semibold flex items-center gap-3">
            <Upload className="w-5 h-5 text-indigo-400" aria-hidden="true" />
            Drop an image to annotate in PinMark
          </div>
        </div>
      )}

      {!baseImage ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <div
            className="max-w-md w-full rounded-2xl border-2 border-dashed p-8 text-center pm-surface"
            style={{ borderColor: 'var(--pm-border-strong)' }}
          >
            <div
              className="w-12 h-12 rounded-2xl mx-auto mb-4 flex items-center justify-center text-white"
              style={{ background: 'linear-gradient(135deg, #4f46e5, #7c3aed)' }}
            >
              <ImagePlus className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="text-lg font-bold tracking-tight">Drop or Paste Any Screenshot</h1>
            <p className="text-[13px] mt-1.5 leading-relaxed" style={{ color: 'var(--pm-text-muted)' }}>
              Drag an image here, press <kbd className="px-1.5 py-0.5 rounded border text-[11px] font-mono">Ctrl+V</kbd> to
              paste from clipboard, or import a saved PinMark <code className="text-[12px]">.json</code> session.
            </p>
            <div className="mt-5 flex items-center justify-center gap-2.5">
              <label
                className="px-4 py-2 rounded-lg font-semibold text-[13px] text-white cursor-pointer"
                style={{ background: 'linear-gradient(135deg, #4f46e5, #6366f1)' }}
              >
                Choose Image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onUploadImageFile(f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={onTriggerImportJson}
                className="px-4 py-2 rounded-lg font-medium text-[13px] border pm-surface-2 cursor-pointer"
              >
                Import Session JSON
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="m-auto p-6">
          <div
            className="relative rounded-lg overflow-hidden border"
            style={{
              width: `${displayW}px`,
              height: `${displayH}px`,
              borderColor: 'var(--pm-border-strong)',
              boxShadow: 'var(--pm-shadow)',
            }}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onDoubleClick={handleDoubleClick}
              style={{
                width: `${displayW}px`,
                height: `${displayH}px`,
                cursor: hoverCursor,
                display: 'block',
                touchAction: 'none',
              }}
            />

            {/* Floating inline text editor for Text Labels */}
            {textDraft && (
              <div
                className="absolute z-20"
                style={{
                  left: `${Math.min(displayW - 180, Math.max(4, textDraft.x * scale))}px`,
                  top: `${Math.min(displayH - 60, Math.max(4, textDraft.y * scale))}px`,
                }}
              >
                <textarea
                  ref={textInputRef}
                  rows={1}
                  placeholder="Type label... (Enter to save)"
                  value={textDraft.value}
                  onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                  onBlur={commitTextDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      commitTextDraft();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      // Mark guarded so the ensuing blur cannot commit a cancelled edit.
                      textCommitGuardRef.current = true;
                      setTextDraft(null);
                    }
                  }}
                  className="min-w-[170px] px-2.5 py-1.5 rounded-lg text-white font-semibold text-[13px] border-2 border-white shadow-xl resize-none focus:outline-none"
                  style={{ backgroundColor: textDraft.color }}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
