import {
  ALL_METADATA_KEYS,
  METADATA_FIELD_LABELS,
  type PinAnnotation,
  type PinMarkSession,
  type Severity,
} from '../types/pinmark';

const SEVERITY_BADGES: Record<Severity, string> = {
  critical: '🔴 Critical',
  major: '🟠 Major',
  minor: '🟡 Minor',
  suggestion: '🔵 Suggestion',
};

const SEVERITY_ORDER: Severity[] = ['critical', 'major', 'minor', 'suggestion'];

export function escapeMarkdownCell(value: string): string {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

/**
 * Encode a URL so it is a valid Markdown link destination.
 * `encodeURI` handles spaces and most unsafe characters, but leaves parentheses untouched;
 * unescaped `(`/`)` prematurely close the link destination and break the report.
 */
export function escapeMarkdownUrl(url: string): string {
  const raw = String(url ?? '').trim();
  let encoded: string;
  try {
    encoded = encodeURI(raw);
  } catch {
    // encodeURI throws on lone surrogates; fall back to escaping only the essentials.
    encoded = raw.replace(/[\s()<>\\]/g, (ch) => encodeURIComponent(ch));
  }
  return encoded
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')
    .replace(/\\/g, '%5C');
}

/**
 * Escape Markdown-significant characters in untrusted text so it renders literally.
 * Preserves line breaks and surrounding whitespace (callers trim as needed).
 */
export function escapeMarkdown(value: string): string {
  return String(value ?? '').replace(/([\\`*_{}[\]()#<>+&!])/g, '\\$1');
}

// Context-specific aliases for the untrusted text fields in the report.
export const escapeMarkdownText = escapeMarkdown;
export const escapeMarkdownProse = escapeMarkdown;
export const escapeMarkdownHeading = escapeMarkdown;
export const escapeMarkdownHeadingText = escapeMarkdown;
export const escapeMarkdownTitle = escapeMarkdown;
export const escapeMarkdownReportTitle = escapeMarkdown;
export const escapeMarkdownInline = escapeMarkdown;
export const escapeMarkdownContent = escapeMarkdown;
export const escapeMarkdownString = escapeMarkdown;
export const escapeMarkdownValue = escapeMarkdown;
export const escapeMd = escapeMarkdown;
export const escapeMdText = escapeMarkdown;
export const escapeMdHeading = escapeMarkdown;
export const markdownEscape = escapeMarkdown;
export const escapeMarkdownDescription = escapeMarkdown;
export const escapeMarkdownPinTitle = escapeMarkdown;
export const escapeMarkdownPinDescription = escapeMarkdown;
export const escapeMarkdownTruncationNote = escapeMarkdown;
export const escapeMarkdownSummary = escapeMarkdown;
export const escapeMdInline = escapeMarkdown;
export const escapeMarkdownInlineText = escapeMarkdown;

export function slugifyFilename(title: string, fallback: string = 'pinmark-report'): string {
  const cleaned = (title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function generateMarkdownReport(
  session: Pick<
    PinMarkSession,
    'title' | 'summary' | 'metadata' | 'includedMetadataKeys' | 'annotations' | 'truncated' | 'truncationNote'
  >,
): string {
  const lines: string[] = [];
  const reportTitle = escapeMarkdown(session.title.trim() || 'PinMark Bug Report');

  lines.push(`# ${reportTitle}`);
  lines.push('');

  if (session.summary.trim()) {
    lines.push(escapeMarkdown(session.summary.trim()));
    lines.push('');
  }

  if (session.truncated && session.truncationNote) {
    lines.push(`> **Note:** ${escapeMarkdown(session.truncationNote)}`);
    lines.push('');
  }

  // Environment Metadata Table
  const includedFields = ALL_METADATA_KEYS.filter(
    (key) => session.includedMetadataKeys[key] !== false && session.metadata[key]?.trim(),
  );

  if (includedFields.length > 0) {
    lines.push('## Environment Metadata');
    lines.push('');
    lines.push('| Field | Value |');
    lines.push('| --- | --- |');
    for (const key of includedFields) {
      const label = METADATA_FIELD_LABELS[key];
      const rawVal = session.metadata[key];
      const formattedVal =
        key === 'url' && /^https?:\/\//i.test(rawVal)
          ? `[${escapeMarkdownCell(rawVal).replace(/[[\]]/g, '\\$&')}](${escapeMarkdownUrl(rawVal)})`
          : escapeMarkdownCell(rawVal);
      lines.push(`| ${label} | ${formattedVal} |`);
    }
    lines.push('');
  }

  // Numbered Pinned Issues Checklist
  const pins = session.annotations
    .filter((a): a is PinAnnotation => a.type === 'pin')
    .sort((a, b) => a.number - b.number);

  lines.push(`## Issues (${pins.length})`);
  lines.push('');

  if (pins.length === 0) {
    lines.push('_No pinned issues added to this report._');
    lines.push('');
  } else {
    // Summary counts by severity
    const counts = SEVERITY_ORDER.map((sev) => {
      const n = pins.filter((p) => p.severity === sev).length;
      return n > 0 ? `${SEVERITY_BADGES[sev]}: **${n}**` : null;
    }).filter(Boolean);
    if (counts.length > 0) {
      lines.push(counts.join(' · '));
      lines.push('');
    }

    for (const pin of pins) {
      const rawPinTitle = pin.title.trim();
      const title = rawPinTitle
        ? escapeMarkdown(rawPinTitle)
        : `Pinned Issue #${pin.number}`;
      const badge = SEVERITY_BADGES[pin.severity];
      lines.push(`- [ ] **#${pin.number} [${badge}]** ${title}`);
      if (pin.description.trim()) {
        const descLines = escapeMarkdown(pin.description.trim()).split(/\r?\n/);
        for (const dl of descLines) {
          lines.push(`  ${dl}`);
        }
      }
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('_Generated locally with **PinMark** (100% client-side, zero-account visual bug reporter)._');
  lines.push('');

  return lines.join('\n');
}
