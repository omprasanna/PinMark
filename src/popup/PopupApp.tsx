import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Clock,
  Crop,
  ExternalLink,
  ImagePlus,
  MapPin,
  Maximize2,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react';
import type { CaptureMode, SessionSummaryItem, ThemeMode } from '../types/pinmark';
import { getExtApi, hasExtApi, isRestrictedUrl } from '../utils/browserApi';
import {
  applyThemeToDocument,
  loadPreferences,
  savePreferences,
} from '../utils/preferences';
import {
  clearAllSessions,
  deleteSession,
  formatBytes,
  listSessions,
} from '../utils/sessionStorage';

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

function getDomainLabel(url: string): string {
  if (!url) return 'Local image';
  if (url.startsWith('local://')) return 'Local image';
  try {
    return new URL(url).hostname;
  } catch {
    return url.slice(0, 28);
  }
}

export function PopupApp() {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [delaySec, setDelaySec] = useState<0 | 3 | 5>(0);
  const [restrictedReason, setRestrictedReason] = useState<string | null>(null);
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [activeWindowId, setActiveWindowId] = useState<number | null>(null);
  const [sessions, setSessions] = useState<SessionSummaryItem[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyMode, setBusyMode] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const refreshSessions = async () => {
    try {
      const { items, totalBytes: bytes } = await listSessions();
      setSessions(items);
      setTotalBytes(bytes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load recent reports.');
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    (async () => {
      const prefs = await loadPreferences();
      setTheme(prefs.theme);
      setDelaySec(prefs.defaultDelaySec);
      applyThemeToDocument(prefs.theme);

      if (hasExtApi()) {
        try {
          const ext = getExtApi();
          const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
          if (tab?.id && typeof tab.windowId === 'number') {
            setActiveTabId(tab.id);
            setActiveWindowId(tab.windowId);
            const check = isRestrictedUrl(tab.url);
            if (check.restricted) {
              setRestrictedReason(check.reason ?? 'This browser page cannot be captured.');
            }
          } else {
            setRestrictedReason('No active webpage tab found.');
          }
        } catch {
          setRestrictedReason('Unable to read active tab details.');
        }
      }

      await refreshSessions();
    })();
  }, []);

  const handleToggleTheme = async () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyThemeToDocument(next);
    await savePreferences({ theme: next });
  };

  const handleSelectDelay = async (next: 0 | 3 | 5) => {
    setDelaySec(next);
    await savePreferences({ defaultDelaySec: next });
  };

  const handleStartCapture = async (mode: Exclude<CaptureMode, 'upload'>) => {
    setErrorMsg(null);
    if (!hasExtApi() || activeTabId === null || activeWindowId === null) {
      setErrorMsg('Cannot capture outside an active browser tab.');
      return;
    }

    setBusyMode(mode);
    try {
      const ext = getExtApi();
      const resp = (await ext.runtime.sendMessage({
        type: 'START_CAPTURE',
        mode,
        delaySec,
        tabId: activeTabId,
        windowId: activeWindowId,
      })) as { ok?: boolean; error?: string } | undefined;

      if (!resp?.ok) {
        setErrorMsg(resp?.error || 'Failed to start capture.');
        setBusyMode(null);
        return;
      }

      window.close();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start capture.');
      setBusyMode(null);
    }
  };

  const handleOpenEditor = async (query: string) => {
    if (hasExtApi()) {
      const ext = getExtApi();
      const url = ext.runtime.getURL(`editor.html${query}`);
      await ext.tabs.create({ url, active: true });
      window.close();
    } else {
      window.open(`editor.html${query}`, '_blank');
    }
  };

  const handleDeleteSession = async (id: string) => {
    await deleteSession(id);
    await refreshSessions();
  };

  const handleClearAll = async () => {
    if (!confirmClearAll) {
      setConfirmClearAll(true);
      return;
    }
    await clearAllSessions();
    setConfirmClearAll(false);
    await refreshSessions();
  };

  const captureDisabled = Boolean(restrictedReason) || Boolean(busyMode);

  return (
    <div className="flex flex-col w-[320px] min-h-[420px] text-[13px]">
      {/* Header */}
      <header
        className="flex items-center justify-between px-3.5 py-2.5 border-b pm-surface"
        style={{ borderColor: 'var(--pm-border)' }}
      >
        <div className="flex items-center gap-2">
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center text-white shadow-sm"
            style={{ background: 'linear-gradient(135deg, #4f46e5, #7c3aed)' }}
          >
            <MapPin className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <div className="font-bold text-[14px] leading-tight tracking-tight">PinMark</div>
            <div className="text-[11px]" style={{ color: 'var(--pm-text-muted)' }}>
              100% Local Bug Reporter
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="pm-tool-btn"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={handleToggleTheme}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-3 space-y-3">
        {/* Restricted Page Banner */}
        {restrictedReason && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg p-2.5 text-[12px] border"
            style={{
              backgroundColor: 'var(--pm-warn-bg)',
              borderColor: 'var(--pm-warn-border)',
              color: 'var(--pm-warn-text)',
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-semibold">Page Capture Unavailable</div>
              <p className="mt-0.5 opacity-90 leading-snug">{restrictedReason}</p>
            </div>
          </div>
        )}

        {/* Runtime Error */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg p-2.5 text-[12px] border"
            style={{
              backgroundColor: 'var(--pm-danger-soft)',
              borderColor: 'var(--pm-danger)',
              color: 'var(--pm-danger)',
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* Capture Action Buttons */}
        <section aria-label="Capture actions" className="space-y-2">
          <button
            type="button"
            disabled={captureDisabled}
            onClick={() => handleStartCapture('full')}
            className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-semibold text-white cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed pm-transition"
            style={{
              background: 'linear-gradient(135deg, #4f46e5, #6366f1)',
            }}
          >
            <span className="flex items-center gap-2">
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
              {busyMode === 'full' ? 'Starting Full Page...' : 'Capture Full Page'}
            </span>
            <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/25 text-white/90">
              Alt+Shift+F
            </kbd>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={captureDisabled}
              onClick={() => handleStartCapture('visible')}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg font-medium border pm-surface cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed pm-transition"
              title="Capture Visible Area (Alt+Shift+V)"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Visible Area</span>
            </button>

            <button
              type="button"
              disabled={captureDisabled}
              onClick={() => handleStartCapture('region')}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg font-medium border pm-surface cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed pm-transition"
              title="Drag to select a specific region"
            >
              <Crop className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Select Region</span>
            </button>
          </div>

          {/* Delay Timer + Local Image Row */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div
              className="inline-flex items-center gap-1 p-0.5 rounded-lg border pm-surface-2"
              role="group"
              aria-label="Capture delay timer"
            >
              <span
                className="pl-1.5 pr-0.5 flex items-center"
                style={{ color: 'var(--pm-text-muted)' }}
                title="Delay before capturing (for hover menus & dropdowns)"
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              {([0, 3, 5] as const).map((sec) => {
                const active = delaySec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectDelay(sec)}
                    className="px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer pm-transition"
                    style={{
                      backgroundColor: active ? 'var(--pm-accent)' : 'transparent',
                      color: active ? '#ffffff' : 'var(--pm-text-muted)',
                    }}
                  >
                    {sec === 0 ? 'Now' : `${sec}s`}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleOpenEditor('?mode=upload')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium border pm-surface cursor-pointer pm-transition"
              title="Open or paste any local screenshot in PinMark Studio"
            >
              <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open Image</span>
            </button>
          </div>
        </section>

        {/* Recent Reports */}
        <section aria-label="Recent reports" className="pt-1">
          <div className="flex items-center justify-between mb-2">
            <h2
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--pm-text-muted)' }}
            >
              Recent Reports ({sessions.length})
            </h2>
          </div>

          {loadingSessions ? (
            <div
              className="text-center py-6 text-[12px]"
              style={{ color: 'var(--pm-text-muted)' }}
            >
              Loading saved sessions...
            </div>
          ) : sessions.length === 0 ? (
            <div
              className="rounded-lg border border-dashed p-4 text-center text-[12px]"
              style={{ borderColor: 'var(--pm-border-strong)', color: 'var(--pm-text-muted)' }}
            >
              No saved reports yet. Capture a page or drop an image to start annotating.
            </div>
          ) : (
            <ul className="space-y-1.5 max-h-[215px] overflow-y-auto pr-0.5">
              {sessions.map((item) => (
                <li
                  key={item.id}
                  className="group flex items-center gap-2.5 p-2 rounded-lg border pm-surface pm-transition"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenEditor(`?session=${encodeURIComponent(item.id)}`)}
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer bg-transparent border-0 p-0"
                  >
                    <div
                      className="w-11 h-9 rounded-md overflow-hidden shrink-0 border flex items-center justify-center"
                      style={{
                        borderColor: 'var(--pm-border)',
                        backgroundColor: 'var(--pm-surface-2)',
                      }}
                    >
                      {item.thumbnailDataUrl ? (
                        <img
                          src={item.thumbnailDataUrl}
                          alt=""
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <Camera className="w-4 h-4 opacity-40" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-[12.5px] truncate">{item.title}</div>
                      <div
                        className="flex items-center gap-1.5 text-[11px] mt-0.5"
                        style={{ color: 'var(--pm-text-muted)' }}
                      >
                        <span className="truncate max-w-[100px]">{getDomainLabel(item.url)}</span>
                        <span>·</span>
                        <span>{formatRelativeTime(item.updatedAt)}</span>
                        {item.pinCount > 0 && (
                          <>
                            <span>·</span>
                            <span style={{ color: 'var(--pm-accent)' }} className="font-semibold">
                              {item.pinCount} pin{item.pinCount === 1 ? '' : 's'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      className="pm-tool-btn"
                      style={{ minInlineSize: '26px', minBlockSize: '26px' }}
                      aria-label={`Open ${item.title}`}
                      title="Open in Editor"
                      onClick={() => handleOpenEditor(`?session=${encodeURIComponent(item.id)}`)}
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="pm-tool-btn"
                      style={{ minInlineSize: '26px', minBlockSize: '26px', color: 'var(--pm-danger)' }}
                      aria-label={`Delete ${item.title}`}
                      title="Delete report"
                      onClick={() => handleDeleteSession(item.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      {/* Storage Usage Footer */}
      <footer
        className="flex items-center justify-between px-3.5 py-2 border-t text-[11px] pm-surface"
        style={{ borderColor: 'var(--pm-border)', color: 'var(--pm-text-muted)' }}
      >
        <span>
          Local storage: <strong style={{ color: 'var(--pm-text)' }}>{formatBytes(totalBytes)}</strong>
        </span>
        {sessions.length > 0 && (
          <div className="flex items-center gap-1.5">
            {confirmClearAll && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="px-1.5 py-0.5 rounded text-[11px] cursor-pointer bg-transparent border-0"
                style={{ color: 'var(--pm-text-muted)' }}
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={handleClearAll}
              className="px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer border-0"
              style={{
                backgroundColor: confirmClearAll ? 'var(--pm-danger)' : 'var(--pm-danger-soft)',
                color: confirmClearAll ? '#ffffff' : 'var(--pm-danger)',
              }}
            >
              {confirmClearAll ? 'Confirm Clear All' : 'Clear All'}
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
