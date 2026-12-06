import { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eraser,
  Info,
  MapPin,
  Trash2,
} from 'lucide-react';
import {
  ALL_METADATA_KEYS,
  METADATA_FIELD_LABELS,
  type MetadataFieldKey,
  type PinAnnotation,
  type Severity,
  type TechnicalMetadata,
} from '../../types/pinmark';

interface SidebarProps {
  title: string;
  summary: string;
  onChangeTitle: (val: string) => void;
  onChangeSummary: (val: string) => void;
  pins: PinAnnotation[];
  selectedId: string | null;
  focusPinId: string | null;
  onFocusPinHandled: () => void;
  onSelectPinCard: (pinId: string) => void;
  onUpdatePin: (pinId: string, patch: Partial<Pick<PinAnnotation, 'title' | 'description' | 'severity'>>) => void;
  onDeletePin: (pinId: string) => void;
  metadata: TechnicalMetadata;
  includedMetadataKeys: Record<MetadataFieldKey, boolean>;
  onToggleMetadataKey: (key: MetadataFieldKey, included: boolean) => void;
  onUpdateMetadataValue: (key: MetadataFieldKey, value: string) => void;
  onStripUrlQueryParams: () => void;
}

const SEVERITY_OPTIONS: Array<{ value: Severity; label: string; color: string; bg: string }> = [
  { value: 'critical', label: 'Critical', color: '#f87171', bg: 'rgba(239, 68, 68, 0.16)' },
  { value: 'major', label: 'Major', color: '#fb923c', bg: 'rgba(249, 115, 22, 0.16)' },
  { value: 'minor', label: 'Minor', color: '#facc15', bg: 'rgba(234, 179, 8, 0.16)' },
  { value: 'suggestion', label: 'Suggestion', color: '#60a5fa', bg: 'rgba(59, 130, 246, 0.16)' },
];

export function Sidebar({
  title,
  summary,
  onChangeTitle,
  onChangeSummary,
  pins,
  selectedId,
  focusPinId,
  onFocusPinHandled,
  onSelectPinCard,
  onUpdatePin,
  onDeletePin,
  metadata,
  includedMetadataKeys,
  onToggleMetadataKey,
  onUpdateMetadataValue,
  onStripUrlQueryParams,
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<'issues' | 'metadata'>('issues');
  const titleInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const prevSelectedIdRef = useRef<string | null>(null);

  // Auto-switch to Issues tab & scroll card into view only when a *different* pin is selected
  useEffect(() => {
    if (selectedId === prevSelectedIdRef.current) return;
    prevSelectedIdRef.current = selectedId;
    if (!selectedId) return;
    const isPin = pins.some((p) => p.id === selectedId);
    if (!isPin) return;
    setActiveTab('issues');
    requestAnimationFrame(() => {
      cardRefs.current[selectedId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [selectedId, pins]);

  // Auto-switch to Issues tab & focus newly placed pin's title input
  useEffect(() => {
    if (!focusPinId) return;
    setActiveTab('issues');
    requestAnimationFrame(() => {
      const input = titleInputRefs.current[focusPinId];
      if (input) {
        input.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        input.focus();
      }
      onFocusPinHandled();
    });
  }, [focusPinId, onFocusPinHandled]);

  const sortedPins = [...pins].sort((a, b) => a.number - b.number);
  const hasUrlQuery = metadata.url.includes('?');

  return (
    <aside
      aria-label="Issues and metadata sidebar"
      className="w-[360px] shrink-0 border-l pm-surface flex flex-col h-full overflow-hidden"
      style={{ borderColor: 'var(--pm-border)' }}
    >
      {/* Report Title & Summary */}
      <div className="p-3.5 border-b space-y-2.5" style={{ borderColor: 'var(--pm-border)' }}>
        <div>
          <label
            htmlFor="pm-report-title"
            className="block text-[11px] font-semibold uppercase tracking-wider mb-1"
            style={{ color: 'var(--pm-text-muted)' }}
          >
            Report Title
          </label>
          <input
            id="pm-report-title"
            type="text"
            value={title}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="e.g. Checkout button overlaps footer on mobile"
            className="w-full px-2.5 py-1.5 rounded-lg border text-[13px] font-semibold pm-surface-2"
            style={{ color: 'var(--pm-text)' }}
          />
        </div>
        <div>
          <label
            htmlFor="pm-report-summary"
            className="block text-[11px] font-semibold uppercase tracking-wider mb-1"
            style={{ color: 'var(--pm-text-muted)' }}
          >
            Summary Notes
          </label>
          <textarea
            id="pm-report-summary"
            rows={2}
            value={summary}
            onChange={(e) => onChangeSummary(e.target.value)}
            placeholder="Steps to reproduce or overall context..."
            className="w-full px-2.5 py-1.5 rounded-lg border text-[12.5px] pm-surface-2 resize-y"
            style={{ color: 'var(--pm-text)' }}
          />
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Sidebar sections"
        className="grid grid-cols-2 p-1.5 gap-1 border-b"
        style={{ borderColor: 'var(--pm-border)' }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'issues'}
          onClick={() => setActiveTab('issues')}
          className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[12.5px] font-semibold cursor-pointer border-0 pm-transition"
          style={{
            backgroundColor: activeTab === 'issues' ? 'var(--pm-accent-soft)' : 'transparent',
            color: activeTab === 'issues' ? 'var(--pm-accent)' : 'var(--pm-text-muted)',
          }}
        >
          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Issues ({sortedPins.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'metadata'}
          onClick={() => setActiveTab('metadata')}
          className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[12.5px] font-semibold cursor-pointer border-0 pm-transition"
          style={{
            backgroundColor: activeTab === 'metadata' ? 'var(--pm-accent-soft)' : 'transparent',
            color: activeTab === 'metadata' ? 'var(--pm-accent)' : 'var(--pm-text-muted)',
          }}
        >
          <Info className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Metadata</span>
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {activeTab === 'issues' ? (
          sortedPins.length === 0 ? (
            <div
              className="rounded-xl border border-dashed p-5 text-center text-[12.5px] mt-2"
              style={{ borderColor: 'var(--pm-border-strong)', color: 'var(--pm-text-muted)' }}
            >
              <MapPin className="w-6 h-6 mx-auto mb-2 opacity-50" aria-hidden="true" />
              <div className="font-semibold" style={{ color: 'var(--pm-text)' }}>
                No pinned comments yet
              </div>
              <p className="mt-1 leading-relaxed">
                Select the <strong>Pin (P)</strong> tool and click anywhere on the screenshot to
                log a numbered issue.
              </p>
            </div>
          ) : (
            sortedPins.map((pin) => {
              const isSelected = selectedId === pin.id;
              const sevInfo =
                SEVERITY_OPTIONS.find((o) => o.value === pin.severity) ?? SEVERITY_OPTIONS[1];

              return (
                <div
                  key={pin.id}
                  ref={(el) => {
                    cardRefs.current[pin.id] = el;
                  }}
                  onClick={() => onSelectPinCard(pin.id)}
                  className="rounded-xl border p-3 space-y-2.5 cursor-pointer pm-transition"
                  style={{
                    backgroundColor: isSelected ? 'var(--pm-accent-soft)' : 'var(--pm-surface-2)',
                    borderColor: isSelected ? 'var(--pm-accent)' : 'var(--pm-border)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-6 h-6 rounded-full text-[12px] font-bold text-white flex items-center justify-center shrink-0 shadow-xs"
                        style={{ backgroundColor: pin.color }}
                      >
                        {pin.number}
                      </span>
                      <select
                        aria-label={`Severity for issue #${pin.number}`}
                        value={pin.severity}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdatePin(pin.id, { severity: e.target.value as Severity })
                        }
                        className="text-[11px] font-bold px-2 py-0.5 rounded-full border-0 cursor-pointer"
                        style={{
                          backgroundColor: sevInfo.bg,
                          color: sevInfo.color,
                        }}
                      >
                        {SEVERITY_OPTIONS.map((opt) => (
                          <option
                            key={opt.value}
                            value={opt.value}
                            style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}
                          >
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="pm-tool-btn"
                        style={{ minInlineSize: '26px', minBlockSize: '26px' }}
                        aria-label={`Locate pin #${pin.number} on canvas`}
                        title="Locate pin on canvas"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectPinCard(pin.id);
                        }}
                      >
                        <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="pm-tool-btn"
                        style={{
                          minInlineSize: '26px',
                          minBlockSize: '26px',
                          color: 'var(--pm-danger)',
                        }}
                        aria-label={`Delete issue #${pin.number}`}
                        title="Delete issue"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePin(pin.id);
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <input
                    ref={(el) => {
                      titleInputRefs.current[pin.id] = el;
                    }}
                    type="text"
                    value={pin.title}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => onUpdatePin(pin.id, { title: e.target.value })}
                    placeholder={`Issue #${pin.number} title...`}
                    className="w-full px-2.5 py-1.5 rounded-lg border text-[12.5px] font-semibold pm-surface"
                    style={{ color: 'var(--pm-text)' }}
                  />

                  <textarea
                    rows={2}
                    value={pin.description}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => onUpdatePin(pin.id, { description: e.target.value })}
                    placeholder="Expected vs. actual behavior..."
                    className="w-full px-2.5 py-1.5 rounded-lg border text-[12px] pm-surface resize-y"
                    style={{ color: 'var(--pm-text)' }}
                  />
                </div>
              );
            })
          )
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[11.5px]">
              <span style={{ color: 'var(--pm-text-muted)' }}>
                Uncheck or edit sensitive fields before export.
              </span>
              {hasUrlQuery && (
                <button
                  type="button"
                  onClick={onStripUrlQueryParams}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border pm-surface-2 cursor-pointer shrink-0"
                  title="Strip query parameters (?...) from URL"
                >
                  <Eraser className="w-3 h-3" aria-hidden="true" />
                  Strip Query
                </button>
              )}
            </div>

            {ALL_METADATA_KEYS.map((key) => {
              const checked = includedMetadataKeys[key] !== false;
              return (
                <div
                  key={key}
                  className="rounded-lg border p-2.5 space-y-1.5 pm-surface-2"
                  style={{ opacity: checked ? 1 : 0.55 }}
                >
                  <label className="flex items-center gap-2 text-[11.5px] font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onToggleMetadataKey(key, e.target.checked)}
                      className="accent-indigo-500 rounded"
                    />
                    <span style={{ color: 'var(--pm-text-muted)' }}>
                      {METADATA_FIELD_LABELS[key]}
                    </span>
                  </label>
                  <input
                    type="text"
                    aria-label={METADATA_FIELD_LABELS[key]}
                    value={metadata[key] ?? ''}
                    onChange={(e) => onUpdateMetadataValue(key, e.target.value)}
                    className="w-full px-2 py-1 rounded-md border text-[12px] font-mono pm-surface"
                    style={{ color: 'var(--pm-text)' }}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
