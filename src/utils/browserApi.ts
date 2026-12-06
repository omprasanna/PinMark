/**
 * Cross-browser WebExtension API accessor (Edge, Chrome, Brave, Firefox MV3).
 * Uses `globalThis.chrome` (natively supported with Promise APIs in modern Chromium & Firefox MV3).
 */
export function getExtApi(): typeof chrome {
  const g = globalThis as unknown as { browser?: typeof chrome; chrome?: typeof chrome };
  if (g.chrome) return g.chrome;
  if (g.browser) return g.browser;
  throw new Error('Extension API is unavailable in this context.');
}

export function hasExtApi(): boolean {
  const g = globalThis as unknown as { browser?: unknown; chrome?: { runtime?: unknown } };
  return Boolean(g.chrome?.runtime || g.browser);
}

export interface RestrictedCheckResult {
  restricted: boolean;
  reason?: string;
}

const RESTRICTED_PREFIXES: Array<{ prefix: string; label: string }> = [
  { prefix: 'chrome://', label: 'Browser internal pages (chrome://) block extension capture.' },
  { prefix: 'edge://', label: 'Browser internal pages (edge://) block extension capture.' },
  { prefix: 'about:', label: 'Browser internal pages (about:) block extension capture.' },
  { prefix: 'chrome-extension://', label: 'Extension pages cannot be captured directly.' },
  { prefix: 'moz-extension://', label: 'Extension pages cannot be captured directly.' },
  { prefix: 'edge-extension://', label: 'Extension pages cannot be captured directly.' },
  { prefix: 'devtools://', label: 'DevTools pages cannot be captured.' },
  { prefix: 'view-source:', label: 'View-source pages restrict extension scripts.' },
];

const RESTRICTED_HOSTS: Array<{ match: (url: URL) => boolean; label: string }> = [
  {
    match: (u) => u.hostname === 'chromewebstore.google.com' || u.hostname === 'chrome.google.com' && u.pathname.startsWith('/webstore'),
    label: 'The Chrome Web Store restricts browser extensions from running scripts.',
  },
  {
    match: (u) => u.hostname === 'microsoftedge.microsoft.com' && u.pathname.startsWith('/addons'),
    label: 'The Microsoft Edge Add-ons store restricts browser extensions.',
  },
  {
    match: (u) => u.hostname === 'addons.mozilla.org' || u.hostname === 'accounts-static.cdn.mozilla.net',
    label: 'Firefox Add-ons (AMO) pages restrict browser extensions for security.',
  },
];

export function isRestrictedUrl(url?: string): RestrictedCheckResult {
  if (!url || !url.trim()) {
    return {
      restricted: true,
      reason: 'This tab cannot be captured (no accessible webpage URL). Switch to a regular website or paste a local image.',
    };
  }

  const lower = url.toLowerCase();
  for (const item of RESTRICTED_PREFIXES) {
    if (lower.startsWith(item.prefix)) {
      return { restricted: true, reason: item.label };
    }
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'file:') {
      return {
        restricted: true,
        reason: `Pages using "${parsed.protocol}" cannot be captured by extensions.`,
      };
    }
    for (const hostRule of RESTRICTED_HOSTS) {
      if (hostRule.match(parsed)) {
        return { restricted: true, reason: hostRule.label };
      }
    }
  } catch {
    return {
      restricted: true,
      reason: 'Invalid or protected tab URL.',
    };
  }

  return { restricted: false };
}
