import {
  ALL_METADATA_KEYS,
  type MetadataFieldKey,
  type TechnicalMetadata,
} from '../types/pinmark';

export interface UserAgentBrand {
  brand: string;
  version: string;
}

export interface RawEnvironmentSnapshot {
  pageTitle: string;
  url: string;
  innerWidth: number;
  innerHeight: number;
  outerWidth?: number;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  userAgent: string;
  platform?: string;
  brands?: UserAgentBrand[];
  brokenImagesCount: number;
  viewportMeta: string;
  timestampMs?: number;
  timezone?: string;
}

export function parseBrowserInfo(
  userAgent: string,
  brands?: UserAgentBrand[],
): string {
  // Prefer structured Client Hints brands when available
  if (brands && brands.length > 0) {
    const cleanBrands = brands.filter(
      (b) => b.brand && !b.brand.includes('Not') && b.brand !== 'Chromium',
    );
    const preferredOrder = ['Microsoft Edge', 'Brave', 'Opera', 'Google Chrome', 'Vivaldi'];
    for (const target of preferredOrder) {
      const match = cleanBrands.find((b) => b.brand.toLowerCase().includes(target.toLowerCase()));
      if (match) {
        return match.version ? `${match.brand} ${match.version}` : match.brand;
      }
    }
    const chromium = brands.find((b) => b.brand === 'Chromium');
    if (chromium && !/Firefox\//i.test(userAgent)) {
      return chromium.version ? `Chromium ${chromium.version}` : 'Chromium';
    }
  }

  // Fallback to UA string parsing (order matters because Edge/Chrome share tokens)
  const edge = userAgent.match(/Edg(?:A|iOS)?\/([\d.]+)/);
  if (edge) return `Microsoft Edge ${edge[1]}`;

  const firefox = userAgent.match(/Firefox\/([\d.]+)/);
  if (firefox) return `Firefox ${firefox[1]}`;

  const opera = userAgent.match(/OPR\/([\d.]+)/);
  if (opera) return `Opera ${opera[1]}`;

  const chrome = userAgent.match(/Chrome\/([\d.]+)/);
  if (chrome) return `Chrome ${chrome[1]}`;

  const safari = userAgent.match(/Version\/([\d.]+).*Safari\//);
  if (safari) return `Safari ${safari[1]}`;

  return 'Unknown Browser';
}

export function parseOsInfo(userAgent: string, platform?: string): string {
  const hint = (platform || '').toLowerCase();
  if (hint === 'windows' || /Windows NT/i.test(userAgent)) {
    const nt = userAgent.match(/Windows NT ([\d.]+)/i);
    if (nt) {
      if (nt[1] === '10.0') return 'Windows 10/11';
      if (nt[1] === '6.3') return 'Windows 8.1';
      if (nt[1] === '6.2') return 'Windows 8';
      if (nt[1] === '6.1') return 'Windows 7';
    }
    return 'Windows';
  }

  if (hint === 'macos' || /Mac OS X/i.test(userAgent)) {
    const mac = userAgent.match(/Mac OS X ([\d_]+)/i);
    if (mac) {
      return `macOS ${mac[1].replace(/_/g, '.')}`;
    }
    return 'macOS';
  }

  if (hint === 'chrome os' || /CrOS/i.test(userAgent)) {
    return 'ChromeOS';
  }

  if (hint === 'android' || /Android/i.test(userAgent)) {
    const ver = userAgent.match(/Android ([\d.]+)/i);
    return ver ? `Android ${ver[1]}` : 'Android';
  }

  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return 'iOS / iPadOS';
  }

  if (hint === 'linux' || /Linux/i.test(userAgent)) {
    return 'Linux';
  }

  return platform || 'Unknown OS';
}

export function estimateBrowserZoom(
  innerWidth: number,
  outerWidth?: number,
  devicePixelRatio: number = 1,
): string {
  if (outerWidth && innerWidth > 0 && outerWidth >= innerWidth) {
    // outerWidth includes small browser frame chrome (~0–16px), so small delta near 100% normalizes to 100%
    const ratio = outerWidth / innerWidth;
    if (ratio >= 0.96 && ratio <= 1.06) {
      return '100%';
    }
    if (ratio > 0.2 && ratio < 6) {
      const pct = Math.round((ratio * 100) / 5) * 5;
      return `~${pct}%`;
    }
  }
  const dprPct = Math.round(devicePixelRatio * 100);
  return `~${dprPct}% (DPR)`;
}

export function buildTechnicalMetadata(raw: RawEnvironmentSnapshot): TechnicalMetadata {
  const date = new Date(raw.timestampMs ?? Date.now());
  const timestampIso = date.toISOString();
  const timezone =
    raw.timezone ||
    (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      } catch {
        return 'UTC';
      }
    })();

  let timestampLocal: string;
  try {
    timestampLocal = new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(date);
  } catch {
    timestampLocal = date.toLocaleString();
  }

  const dpr = Number((raw.devicePixelRatio || 1).toFixed(2));

  return {
    pageTitle: raw.pageTitle?.trim() || 'Untitled Page',
    url: raw.url || '',
    viewport: `${Math.round(raw.innerWidth)} × ${Math.round(raw.innerHeight)} px`,
    screenResolution: `${Math.round(raw.screenWidth)} × ${Math.round(raw.screenHeight)} px`,
    devicePixelRatio: `${dpr}x`,
    browserZoomEstimate: estimateBrowserZoom(raw.innerWidth, raw.outerWidth, dpr),
    browser: parseBrowserInfo(raw.userAgent || '', raw.brands),
    os: parseOsInfo(raw.userAgent || '', raw.platform),
    timestampIso,
    timestampLocal,
    timezone,
    brokenImagesCount:
      raw.brokenImagesCount === 0
        ? '0 broken images'
        : `${raw.brokenImagesCount} broken image${raw.brokenImagesCount === 1 ? '' : 's'}`,
    viewportMeta: raw.viewportMeta?.trim() || 'Not set',
  };
}

export function createDefaultIncludedMetadata(): Record<MetadataFieldKey, boolean> {
  const map = {} as Record<MetadataFieldKey, boolean>;
  for (const key of ALL_METADATA_KEYS) {
    map[key] = true;
  }
  return map;
}

export function buildUploadMetadata(fileName: string, width: number, height: number): TechnicalMetadata {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const ua = nav?.userAgent ?? '';
  const uaData = (nav as unknown as { userAgentData?: { brands?: UserAgentBrand[]; platform?: string } })?.userAgentData;
  const scr = typeof screen !== 'undefined' ? screen : { width: 0, height: 0 };

  return buildTechnicalMetadata({
    pageTitle: fileName || 'Local Image',
    url: 'local://uploaded-image',
    innerWidth: width,
    innerHeight: height,
    screenWidth: scr.width || width,
    screenHeight: scr.height || height,
    devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    userAgent: ua,
    platform: uaData?.platform,
    brands: uaData?.brands,
    brokenImagesCount: 0,
    viewportMeta: 'N/A (Local Image)',
  });
}
