export interface FeelPrefs {
  readonly muted: boolean;
  /** 0 to 1. */
  readonly volume: number;
  readonly haptics: boolean;
}

export interface PrefsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const FEEL_PREFS_KEY = "baton:feel";
export const DEFAULT_FEEL_PREFS: FeelPrefs = Object.freeze({ muted: false, volume: 0.8, haptics: true });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// The stored text comes from the browser and may be anything: every field is checked on its own.
export function parseFeelPrefs(raw: string | null): FeelPrefs {
  if (raw === null) return DEFAULT_FEEL_PREFS;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return DEFAULT_FEEL_PREFS;
  }
  if (!isRecord(data)) return DEFAULT_FEEL_PREFS;
  const { muted, volume, haptics } = data;
  return {
    muted: typeof muted === "boolean" ? muted : DEFAULT_FEEL_PREFS.muted,
    volume: typeof volume === "number" && Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULT_FEEL_PREFS.volume,
    haptics: typeof haptics === "boolean" ? haptics : DEFAULT_FEEL_PREFS.haptics,
  };
}

// Storage access throws in some private modes and sandboxed frames: that is a system boundary.
export function loadFeelPrefs(storage: PrefsStorage | null): FeelPrefs {
  if (storage === null) return DEFAULT_FEEL_PREFS;
  try {
    return parseFeelPrefs(storage.getItem(FEEL_PREFS_KEY));
  } catch {
    return DEFAULT_FEEL_PREFS;
  }
}

export function saveFeelPrefs(storage: PrefsStorage | null, prefs: FeelPrefs): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(FEEL_PREFS_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

/** Reads what is stored, applies the patch, writes it back and returns the result. */
export function updateFeelPrefs(storage: PrefsStorage | null, patch: Partial<FeelPrefs>): FeelPrefs {
  const next = { ...loadFeelPrefs(storage), ...patch };
  saveFeelPrefs(storage, next);
  return next;
}

export function browserStorage(): PrefsStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
