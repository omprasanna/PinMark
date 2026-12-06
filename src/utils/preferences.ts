import type { ThemeMode, UserPreferences } from '../types/pinmark';
import { getExtApi, hasExtApi } from './browserApi';

const PREFS_KEY = 'pinmark_preferences';

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'dark',
  defaultDelaySec: 0,
  pdfIncludeThumbnails: true,
};

export async function loadPreferences(): Promise<UserPreferences> {
  if (!hasExtApi()) {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
    } catch {
      // ignore storage errors
    }
    return { ...DEFAULT_PREFERENCES };
  }

  try {
    const ext = getExtApi();
    const res = await ext.storage.local.get(PREFS_KEY);
    const saved = res[PREFS_KEY] as Partial<UserPreferences> | undefined;
    return { ...DEFAULT_PREFERENCES, ...(saved ?? {}) };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function savePreferences(patch: Partial<UserPreferences>): Promise<UserPreferences> {
  const current = await loadPreferences();
  const next: UserPreferences = { ...current, ...patch };

  if (!hasExtApi()) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  }

  try {
    const ext = getExtApi();
    await ext.storage.local.set({ [PREFS_KEY]: next });
  } catch {
    // ignore
  }
  return next;
}

export function applyThemeToDocument(theme: ThemeMode): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = theme;
  }
}
