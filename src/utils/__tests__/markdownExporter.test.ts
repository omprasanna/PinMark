import { describe, expect, it } from 'vitest';
import type { PinAnnotation } from '../../types/pinmark';
import {
  escapeMarkdownCell,
  escapeMarkdownUrl,
  generateMarkdownReport,
  slugifyFilename,
} from '../markdownExporter';
import {
  buildTechnicalMetadata,
  createDefaultIncludedMetadata,
} from '../metadataParser';

describe('markdownExporter', () => {
  it('generates clean GitHub/Linear/Jira-ready Markdown with filtered metadata and severity badges', () => {
    const metadata = buildTechnicalMetadata({
      pageTitle: 'Pricing | Acme',
      url: 'https://acme.example/pricing',
      innerWidth: 1440,
      innerHeight: 900,
      screenWidth: 1920,
      screenHeight: 1080,
      devicePixelRatio: 1,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0 Edg/131.0.0.0',
      brokenImagesCount: 1,
      viewportMeta: 'width=device-width, initial-scale=1',
      timestampMs: Date.UTC(2026, 11, 5, 12, 0, 0),
      timezone: 'UTC',
    });

    const included = createDefaultIncludedMetadata();
    included.timestampIso = false; // User unchecked ISO timestamp

    const pins: PinAnnotation[] = [
      {
        id: 'p2',
        type: 'pin',
        number: 2,
        x: 300,
        y: 400,
        color: '#f97316',
        strokeWidth: 4,
        title: 'CTA button clipped on right edge',
        description: 'Occurs below 1280px width.',
        severity: 'major',
      },
      {
        id: 'p1',
        type: 'pin',
        number: 1,
        x: 120,
        y: 80,
        color: '#ef4444',
        strokeWidth: 4,
        title: 'Hero image fails to load',
        description: 'Returns 404 from CDN.\nNeeds fallback asset.',
        severity: 'critical',
      },
    ];

    const md = generateMarkdownReport({
      title: 'Pricing Page QA Audit',
      summary: 'Found two layout/asset bugs during pre-launch QA.',
      metadata,
      includedMetadataKeys: included,
      annotations: pins,
      truncated: false,
    });

    expect(md).toContain('# Pricing Page QA Audit');
    expect(md).toContain('Found two layout/asset bugs during pre-launch QA.');
    expect(md).toContain('| Page Title | Pricing \\| Acme |');
    expect(md).toContain('| URL | [https://acme.example/pricing](https://acme.example/pricing) |');
    expect(md).not.toContain('| Timestamp (ISO 8601) |');
    expect(md).toContain('## Issues (2)');
    // Sorted by pin number (#1 before #2)
    const idx1 = md.indexOf('- [ ] **#1 [🔴 Critical]** Hero image fails to load');
    const idx2 = md.indexOf('- [ ] **#2 [🟠 Major]** CTA button clipped on right edge');
    expect(idx1).toBeGreaterThan(-1);
    expect(idx2).toBeGreaterThan(idx1);
    expect(md).toContain('  Returns 404 from CDN.');
    expect(md).toContain('  Needs fallback asset.');
  });

  it('escapes pipes and newlines in table cells and slugifies filenames cleanly', () => {
    expect(escapeMarkdownCell('A | B\nC')).toBe('A \\| B C');
    expect(slugifyFilename('Checkout Bug #42 — Edge/Windows!')).toBe(
      'checkout-bug-42-edge-windows',
    );
    expect(slugifyFilename('   ')).toBe('pinmark-report');
  });

  it('encodes Markdown-breaking characters in URL destinations', () => {
    expect(escapeMarkdownUrl('https://en.wikipedia.org/wiki/Foo_(bar)')).toBe(
      'https://en.wikipedia.org/wiki/Foo_%28bar%29',
    );
    expect(escapeMarkdownUrl('https://acme.example/search?q=hello world')).toBe(
      'https://acme.example/search?q=hello%20world',
    );
  });
});
