import { describe, expect, it } from 'vitest';
import type { PinMarkSession } from '../../types/pinmark';
import {
  buildTechnicalMetadata,
  createDefaultIncludedMetadata,
} from '../metadataParser';
import { sanitizePdfText } from '../pdfExporter';
import {
  dataUrlToBlob,
  parseImportedSessionJson,
  serializeSessionToJson,
} from '../sessionStorage';

// 1x1 transparent PNG data URL
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('portable session JSON serialization', () => {
  it('round-trips a self-contained PinMark session JSON with embedded screenshot', async () => {
    const metadata = buildTechnicalMetadata({
      pageTitle: 'Dashboard',
      url: 'https://app.example.com/dashboard',
      innerWidth: 1280,
      innerHeight: 800,
      screenWidth: 1920,
      screenHeight: 1080,
      devicePixelRatio: 1,
      userAgent: 'Mozilla/5.0 Chrome/131.0.0.0',
      brokenImagesCount: 0,
      viewportMeta: 'width=device-width, initial-scale=1',
    });

    const original: PinMarkSession = {
      id: 'pm-test-1',
      createdAt: 1733400000000,
      updatedAt: 1733400005000,
      title: 'Dashboard Bug Report',
      summary: 'Sidebar overlaps table.',
      captureMode: 'full',
      truncated: false,
      imageWidth: 1,
      imageHeight: 1,
      imageBlob: dataUrlToBlob(TINY_PNG_DATA_URL),
      thumbnailDataUrl: TINY_PNG_DATA_URL,
      metadata,
      includedMetadataKeys: createDefaultIncludedMetadata(),
      annotations: [
        {
          id: 'pin-1',
          type: 'pin',
          number: 1,
          x: 42,
          y: 84,
          color: '#ef4444',
          strokeWidth: 4,
          title: 'Misaligned icon',
          description: 'Icon shifts 4px down.',
          severity: 'minor',
        },
      ],
    };

    const rawJson = await serializeSessionToJson(original);
    const parsed = parseImportedSessionJson(rawJson);

    expect(parsed.title).toBe('Dashboard Bug Report');
    expect(parsed.summary).toBe('Sidebar overlaps table.');
    expect(parsed.captureMode).toBe('full');
    expect(parsed.annotations).toHaveLength(1);
    expect(parsed.metadata.url).toBe('https://app.example.com/dashboard');
    expect(parsed.imageBlob.size).toBeGreaterThan(0);
    expect(parsed.imageBlob.type).toBe('image/png');
  });

  it('normalizes missing metadata fields safely on partial session JSON import', () => {
    const partial = JSON.stringify({
      schemaVersion: 1,
      app: 'PinMark',
      session: {
        title: 'Partial Backup',
        imageDataUrl: TINY_PNG_DATA_URL,
      },
    });
    const parsed = parseImportedSessionJson(partial);
    expect(parsed.title).toBe('Partial Backup');
    expect(parsed.metadata.url).toBe('');
    expect(parsed.metadata.browser).toBe('');
    expect(parsed.annotations).toEqual([]);
  });

  it('drops malformed annotations and coerces unsafe fields on import', () => {
    const payload = JSON.stringify({
      schemaVersion: 1,
      app: 'PinMark',
      session: {
        imageDataUrl: TINY_PNG_DATA_URL,
        captureMode: 'not-a-real-mode',
        annotations: [
          null,
          { id: 'pin-1', type: 'pin', number: 'x', x: 'left', severity: 'nope' },
          { id: 'fh-short', type: 'freehand', points: [{ x: 1, y: 2 }] },
          { id: 'fh-ok', type: 'freehand', points: [{ x: 1, y: 2 }, { x: 3, y: 4 }] },
          { id: 'bad', type: 'unknown' },
          { id: 'pin-1', type: 'pin', number: 2, x: 5, y: 6 },
        ],
      },
    });

    const parsed = parseImportedSessionJson(payload);

    expect(parsed.captureMode).toBe('upload');
    expect(parsed.annotations).toHaveLength(3);
    const pin = parsed.annotations[0];
    expect(pin.type).toBe('pin');
    if (pin.type === 'pin') {
      expect(pin.number).toBe(2);
      expect(pin.x).toBe(0);
      expect(pin.y).toBe(0);
      expect(pin.severity).toBe('major');
    }
    expect(parsed.annotations[1].id).toBe('fh-ok');
    // Duplicate ids are suffixed so selection/history stay unambiguous.
    expect(parsed.annotations[2].id).toBe('pin-1-5');
  });

  it('rejects non-string embedded image data without a TypeError', () => {
    const payload = JSON.stringify({
      schemaVersion: 1,
      app: 'PinMark',
      session: { imageDataUrl: 123 },
    });
    expect(() => parseImportedSessionJson(payload)).toThrow(/missing embedded screenshot/i);
  });

  it('sanitizes unsupported Unicode symbols cleanly for jsPDF standard fonts', () => {
    expect(sanitizePdfText('🔴 Bug — 1920 × 1080 → “Fixed”…')).toBe(
      ' Bug - 1920 x 1080 -> "Fixed"...',
    );
  });

  it('rejects malformed or non-PinMark JSON cleanly', () => {
    expect(() => parseImportedSessionJson('not-json')).toThrow(/not valid JSON/i);
    expect(() => parseImportedSessionJson(JSON.stringify({ app: 'Other' }))).toThrow(
      /Unrecognized PinMark session/i,
    );
  });
});
