import { describe, expect, it } from 'vitest';
import { isRestrictedUrl } from '../browserApi';
import {
  buildTechnicalMetadata,
  estimateBrowserZoom,
  parseBrowserInfo,
  parseOsInfo,
} from '../metadataParser';

describe('metadataParser & restricted URL checks', () => {
  it('parses Microsoft Edge from userAgentData brands and UA fallback', () => {
    expect(
      parseBrowserInfo('Mozilla/5.0 Chrome/131.0.0.0', [
        { brand: 'Chromium', version: '131' },
        { brand: 'Microsoft Edge', version: '131' },
        { brand: 'Not?A_Brand', version: '24' },
      ]),
    ).toBe('Microsoft Edge 131');

    expect(
      parseBrowserInfo(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.51',
      ),
    ).toBe('Microsoft Edge 131.0.2903.51');
  });

  it('parses Firefox and Chrome from UA strings', () => {
    expect(
      parseBrowserInfo(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0',
      ),
    ).toBe('Firefox 140.0');

    expect(
      parseBrowserInfo(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0.6723.92 Safari/537.36',
      ),
    ).toBe('Chrome 130.0.6723.92');
  });

  it('parses Windows, macOS, and Linux operating systems cleanly', () => {
    expect(parseOsInfo('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('Windows 10/11');
    expect(parseOsInfo('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6_1)')).toBe('macOS 14.6.1');
    expect(parseOsInfo('Mozilla/5.0 (X11; Linux x86_64)', 'Linux')).toBe('Linux');
  });

  it('estimates zoom levels cleanly', () => {
    expect(estimateBrowserZoom(1440, 1456, 1)).toBe('100%');
    expect(estimateBrowserZoom(960, 1440, 1.5)).toBe('~150%');
  });

  it('builds complete structured technical metadata including DOM health checks', () => {
    const meta = buildTechnicalMetadata({
      pageTitle: 'Checkout · Example Store',
      url: 'https://example.com/checkout?token=abc',
      innerWidth: 1280,
      innerHeight: 720,
      outerWidth: 1296,
      screenWidth: 1920,
      screenHeight: 1080,
      devicePixelRatio: 1.5,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0',
      brokenImagesCount: 2,
      viewportMeta: 'width=device-width, initial-scale=1',
      timestampMs: Date.UTC(2026, 11, 5, 14, 30, 0),
      timezone: 'Asia/Kolkata',
    });

    expect(meta.pageTitle).toBe('Checkout · Example Store');
    expect(meta.url).toBe('https://example.com/checkout?token=abc');
    expect(meta.viewport).toBe('1280 × 720 px');
    expect(meta.screenResolution).toBe('1920 × 1080 px');
    expect(meta.devicePixelRatio).toBe('1.5x');
    expect(meta.browserZoomEstimate).toBe('100%');
    expect(meta.browser).toBe('Firefox 140.0');
    expect(meta.os).toBe('Windows 10/11');
    expect(meta.timestampIso).toBe('2026-12-05T14:30:00.000Z');
    expect(meta.timezone).toBe('Asia/Kolkata');
    expect(meta.brokenImagesCount).toBe('2 broken images');
    expect(meta.viewportMeta).toBe('width=device-width, initial-scale=1');
  });

  it('detects restricted browser pages across Chrome, Edge, and Firefox', () => {
    expect(isRestrictedUrl('chrome://extensions').restricted).toBe(true);
    expect(isRestrictedUrl('edge://settings').restricted).toBe(true);
    expect(isRestrictedUrl('about:debugging#/runtime/this-firefox').restricted).toBe(true);
    expect(isRestrictedUrl('https://chromewebstore.google.com/detail/xyz').restricted).toBe(true);
    expect(isRestrictedUrl('https://microsoftedge.microsoft.com/addons/detail/xyz').restricted).toBe(true);
    expect(isRestrictedUrl('https://addons.mozilla.org/en-US/firefox/').restricted).toBe(true);
    expect(isRestrictedUrl(undefined).restricted).toBe(true);

    expect(isRestrictedUrl('https://github.com/omprasanna/PinMark').restricted).toBe(false);
    expect(isRestrictedUrl('http://localhost:5173/dashboard').restricted).toBe(false);
  });
});
