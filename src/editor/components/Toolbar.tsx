import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ClipboardCopy,
  Download,
  EyeOff,
  FileCode2,
  FileJson,
  FileText,
  ImageDown,
  ImagePlus,
  MapPin,
  Moon,
  MousePointer2,
  PanelRightClose,
  PanelRightOpen,
  PenTool,
  Redo2,
  Square,
  Sun,
  Trash2,
  Type,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ANNOTATION_COLORS,
  type StrokeSize,
  type ThemeMode,
  type ToolType,
} from '../../types/pinmark';

interface ToolbarProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  activeColor: string;
  onSelectColor: (color: string) => void;
  strokeSize: StrokeSize;
  onSelectStrokeSize: (size: StrokeSize) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  hasSelection: boolean;
  onDeleteSelected: () => void;
  zoomPercent: number;
  zoomMode: 'fit' | 'custom';
  onZoomFit: () => void;
  onZoom100: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  hasSession: boolean;
  exportBusy: boolean;
  pdfIncludeThumbnails: boolean;
  onTogglePdfThumbnails: (val: boolean) => void;
  onCopyPng: () => void;
  onDownloadPng: () => void;
  onExportPdf: () => void;
  onCopyMarkdown: () => void;
  onDownloadMarkdown: () => void;
  onExportJson: () => void;
  onTriggerImportJson: () => void;
  onTriggerOpenImage: () => void;
}

const TOOL_BUTTONS: Array<{
  id: ToolType;
  label: string;
  shortcut: string;
  Icon: typeof MousePointer2;
}> = [
  { id: 'select', label: 'Select & Move', shortcut: 'V', Icon: MousePointer2 },
  { id: 'pin', label: 'Pinned Comment', shortcut: 'P', Icon: MapPin },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', Icon: ArrowUpRight },
  { id: 'rect', label: 'Rectangle Box', shortcut: 'R', Icon: Square },
  { id: 'freehand', label: 'Freehand Pen', shortcut: 'D', Icon: PenTool },
  { id: 'blur', label: 'Blur / Redact', shortcut: 'B', Icon: EyeOff },
  { id: 'text', label: 'Text Label', shortcut: 'T', Icon: Type },
];

export function Toolbar({
  activeTool,
  onSelectTool,
  activeColor,
  onSelectColor,
  strokeSize,
  onSelectStrokeSize,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  hasSelection,
  onDeleteSelected,
  zoomPercent,
  zoomMode,
  onZoomFit,
  onZoom100,
  onZoomIn,
  onZoomOut,
  theme,
  onToggleTheme,
  sidebarOpen,
  onToggleSidebar,
  hasSession,
  exportBusy,
  pdfIncludeThumbnails,
  onTogglePdfThumbnails,
  onCopyPng,
  onDownloadPng,
  onExportPdf,
  onCopyMarkdown,
  onDownloadMarkdown,
  onExportJson,
  onTriggerImportJson,
  onTriggerOpenImage,
}: ToolbarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Close Export dropdown on outside click or Escape
  useEffect(() => {
    if (!exportOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportOpen]);

  // Roving tabindex arrow-key navigation fallback when native `focusgroup` is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) return;

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button[data-tb-item="true"]'));

    const items = getItems();
    items.forEach((btn, idx) => {
      btn.tabIndex = idx === 0 ? 0 : -1;
    });

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLButtonElement | null;
      const currentItems = getItems();
      if (target && currentItems.includes(target)) {
        currentItems.forEach((b) => {
          b.tabIndex = b === target ? 0 : -1;
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const currentItems = getItems();
      const idx = currentItems.indexOf(document.activeElement as HTMLButtonElement);
      if (idx === -1) return;

      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % currentItems.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + currentItems.length) % currentItems.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = currentItems.length - 1;

      if (nextIdx !== -1) {
        e.preventDefault();
        currentItems[nextIdx]?.focus();
      }
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const runMenuAction = (fn: () => void) => {
    setExportOpen(false);
    fn();
  };

  return (
    <header
      className="h-[52px] shrink-0 px-3 border-b flex items-center justify-between gap-2 pm-surface select-none z-30"
      style={{ borderColor: 'var(--pm-border)' }}
    >
      {/* Brand */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white shadow-sm"
          style={{ background: 'linear-gradient(135deg, #4f46e5, #7c3aed)' }}
        >
          <MapPin className="w-4 h-4" aria-hidden="true" />
        </div>
        <span className="font-bold text-[14px] tracking-tight hidden xl:inline">PinMark</span>
      </div>

      {/* Main Composite Annotation Toolbar */}
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="Annotation tools"
        {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
        className="flex items-center gap-1 overflow-x-auto py-1"
      >
        {/* Drawing Tools */}
        <div role="group" aria-label="Drawing tools" className="flex items-center gap-0.5">
          {TOOL_BUTTONS.map(({ id, label, shortcut, Icon }) => {
            const pressed = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                data-tb-item="true"
                className="pm-tool-btn px-2 gap-1"
                aria-label={`${label} (${shortcut})`}
                aria-pressed={pressed}
                title={`${label} (${shortcut})`}
                onClick={() => onSelectTool(id)}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span className="text-[11px] font-mono opacity-65 hidden 2xl:inline">{shortcut}</span>
              </button>
            );
          })}
        </div>

        <span role="separator" aria-orientation="vertical" className="pm-separator" />

        {/* Color Swatches */}
        <div role="group" aria-label="Annotation color" className="flex items-center gap-1 px-1">
          {ANNOTATION_COLORS.map((swatch) => {
            const selected = activeColor === swatch.value;
            return (
              <button
                key={swatch.value}
                type="button"
                data-tb-item="true"
                aria-label={`Color ${swatch.name}`}
                aria-pressed={selected}
                title={swatch.name}
                onClick={() => onSelectColor(swatch.value)}
                className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer bg-transparent border-0 p-0"
                style={{
                  boxShadow: selected
                    ? `0 0 0 2px var(--pm-surface), 0 0 0 4px ${swatch.value}`
                    : 'none',
                }}
              >
                <span
                  className="w-4 h-4 rounded-full block border border-white/30"
                  style={{ backgroundColor: swatch.value }}
                />
              </button>
            );
          })}
        </div>

        <span role="separator" aria-orientation="vertical" className="pm-separator" />

        {/* Stroke Thickness */}
        <div role="group" aria-label="Stroke thickness" className="flex items-center gap-0.5">
          {(['S', 'M', 'L'] as const).map((sz) => (
            <button
              key={sz}
              type="button"
              data-tb-item="true"
              className="pm-tool-btn text-[11px] font-bold px-1.5"
              aria-label={`Stroke thickness ${sz}`}
              aria-pressed={strokeSize === sz}
              title={`Stroke thickness: ${sz}`}
              onClick={() => onSelectStrokeSize(sz)}
            >
              {sz}
            </button>
          ))}
        </div>

        <span role="separator" aria-orientation="vertical" className="pm-separator" />

        {/* History & Delete Actions */}
        <div role="group" aria-label="History actions" className="flex items-center gap-0.5">
          <button
            type="button"
            data-tb-item="true"
            className="pm-tool-btn"
            aria-label="Undo (Ctrl+Z)"
            aria-disabled={!canUndo}
            title="Undo (Ctrl/Cmd+Z)"
            onClick={() => {
              if (canUndo) onUndo();
            }}
          >
            <Undo2 className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-tb-item="true"
            className="pm-tool-btn"
            aria-label="Redo (Ctrl+Shift+Z)"
            aria-disabled={!canRedo}
            title="Redo (Ctrl/Cmd+Shift+Z)"
            onClick={() => {
              if (canRedo) onRedo();
            }}
          >
            <Redo2 className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-tb-item="true"
            className="pm-tool-btn"
            style={{ color: hasSelection ? 'var(--pm-danger)' : undefined }}
            aria-label="Delete selected annotation (Delete)"
            aria-disabled={!hasSelection}
            title="Delete selected annotation (Delete / Backspace)"
            onClick={() => {
              if (hasSelection) onDeleteSelected();
            }}
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="pm-separator" />

        {/* Zoom Controls */}
        <div role="group" aria-label="Zoom controls" className="flex items-center gap-0.5">
          <button
            type="button"
            data-tb-item="true"
            className="pm-tool-btn"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={onZoomOut}
          >
            <ZoomOut className="w-4 h-4" aria-hidden="true" />
          </button>
          <span
            className="text-[11px] font-mono w-10 text-center tabular-nums"
            style={{ color: 'var(--pm-text-muted)' }}
          >
            {zoomPercent}%
          </span>
          <button
            type="button"
            data-tb-item="true"
            className="pm-tool-btn"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={onZoomIn}
          >
            <ZoomIn className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-tb-item="true"
            className="pm-tool-btn text-[11px] font-medium px-2"
            aria-pressed={zoomMode === 'fit'}
            title="Fit screenshot to stage width"
            onClick={onZoomFit}
          >
            Fit
          </button>
          <button
            type="button"
            data-tb-item="true"
            className="pm-tool-btn text-[11px] font-medium px-2"
            aria-pressed={zoomMode === 'custom' && zoomPercent === 100}
            title="Actual size (100%)"
            onClick={onZoom100}
          >
            100%
          </button>
        </div>
      </div>

      {/* Right Actions: Open Image, Theme, Export, Sidebar */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          className="pm-tool-btn"
          aria-label="Open local image"
          title="Open or paste local image"
          onClick={onTriggerOpenImage}
        >
          <ImagePlus className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          className="pm-tool-btn"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        {/* Export Dropdown Menu */}
        <div className="relative" ref={menuContainerRef}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={exportOpen}
            disabled={exportBusy}
            onClick={() => setExportOpen((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold text-white cursor-pointer disabled:opacity-50 pm-transition"
            style={{ background: 'linear-gradient(135deg, #4f46e5, #6366f1)' }}
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{exportBusy ? 'Exporting...' : 'Export'}</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
          </button>

          {exportOpen && (
            <div
              role="menu"
              aria-label="Export options"
              className="absolute right-0 mt-1.5 w-64 rounded-xl border p-1.5 pm-surface z-50 text-[13px]"
              style={{
                borderColor: 'var(--pm-border-strong)',
                boxShadow: 'var(--pm-shadow)',
              }}
            >
              <button
                type="button"
                role="menuitem"
                disabled={!hasSession}
                onClick={() => runMenuAction(onCopyPng)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left cursor-pointer bg-transparent border-0 disabled:opacity-40 hover:bg-[var(--pm-surface-hover)]"
                style={{ color: 'var(--pm-text)' }}
              >
                <ClipboardCopy className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-medium leading-tight">Copy Annotated PNG</div>
                  <div className="text-[11px]" style={{ color: 'var(--pm-text-muted)' }}>
                    Paste into GitHub, Slack, Jira
                  </div>
                </div>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={!hasSession}
                onClick={() => runMenuAction(onDownloadPng)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left cursor-pointer bg-transparent border-0 disabled:opacity-40 hover:bg-[var(--pm-surface-hover)]"
                style={{ color: 'var(--pm-text)' }}
              >
                <ImageDown className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-medium leading-tight">Download Annotated PNG</div>
                  <div className="text-[11px]" style={{ color: 'var(--pm-text-muted)' }}>
                    Full-resolution image file
                  </div>
                </div>
              </button>

              <div className="my-1 border-t" style={{ borderColor: 'var(--pm-border)' }} />

              <button
                type="button"
                role="menuitem"
                disabled={!hasSession}
                onClick={() => runMenuAction(onExportPdf)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left cursor-pointer bg-transparent border-0 disabled:opacity-40 hover:bg-[var(--pm-surface-hover)]"
                style={{ color: 'var(--pm-text)' }}
              >
                <FileText className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-medium leading-tight">Export PDF Bug Report</div>
                  <div className="text-[11px]" style={{ color: 'var(--pm-text-muted)' }}>
                    Metadata table + issues + pages
                  </div>
                </div>
              </button>

              <label
                className="flex items-center gap-2 px-3 py-1.5 text-[12px] cursor-pointer select-none"
                style={{ color: 'var(--pm-text-muted)' }}
              >
                <input
                  type="checkbox"
                  checked={pdfIncludeThumbnails}
                  onChange={(e) => onTogglePdfThumbnails(e.target.checked)}
                  className="accent-indigo-500 rounded"
                />
                <span>Include pin thumbnails in PDF</span>
              </label>

              <div className="my-1 border-t" style={{ borderColor: 'var(--pm-border)' }} />

              <button
                type="button"
                role="menuitem"
                disabled={!hasSession}
                onClick={() => runMenuAction(onCopyMarkdown)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left cursor-pointer bg-transparent border-0 disabled:opacity-40 hover:bg-[var(--pm-surface-hover)]"
                style={{ color: 'var(--pm-text)' }}
              >
                <FileCode2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Copy Markdown to Clipboard</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={!hasSession}
                onClick={() => runMenuAction(onDownloadMarkdown)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left cursor-pointer bg-transparent border-0 disabled:opacity-40 hover:bg-[var(--pm-surface-hover)]"
                style={{ color: 'var(--pm-text)' }}
              >
                <Download className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Download Markdown (.md)</span>
              </button>

              <div className="my-1 border-t" style={{ borderColor: 'var(--pm-border)' }} />

              <button
                type="button"
                role="menuitem"
                disabled={!hasSession}
                onClick={() => runMenuAction(onExportJson)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left cursor-pointer bg-transparent border-0 disabled:opacity-40 hover:bg-[var(--pm-surface-hover)]"
                style={{ color: 'var(--pm-text)' }}
              >
                <FileJson className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                <span>Export Session JSON (.json)</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => runMenuAction(onTriggerImportJson)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left cursor-pointer bg-transparent border-0 hover:bg-[var(--pm-surface-hover)]"
                style={{ color: 'var(--pm-text)' }}
              >
                <Upload className="w-4 h-4 text-purple-400 shrink-0" aria-hidden="true" />
                <span>Import Session JSON</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="pm-tool-btn"
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-pressed={sidebarOpen}
          title={sidebarOpen ? 'Collapse Issues & Metadata Sidebar' : 'Expand Issues & Metadata Sidebar'}
          onClick={onToggleSidebar}
        >
          {sidebarOpen ? (
            <PanelRightClose className="w-4 h-4" aria-hidden="true" />
          ) : (
            <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
}
