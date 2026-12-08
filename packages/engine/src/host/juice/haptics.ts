import { browserStorage, loadFeelPrefs, updateFeelPrefs, type PrefsStorage } from "./prefs";

export const HAPTIC_NAMES = [
  "tap", "light", "success", "perfect", "miss", "hit", "combo", "countdown", "gameover", "victory",
] as const;
export type HapticName = (typeof HAPTIC_NAMES)[number];

// Vibrate, pause, vibrate... in milliseconds. Short on purpose: a buzz confirms, it does not narrate.
export const HAPTIC_PATTERNS: Readonly<Record<HapticName, readonly number[]>> = {
  tap: [8],
  light: [12],
  success: [14, 40, 14],
  perfect: [10, 30, 10, 30, 24],
  miss: [40],
  hit: [28, 24, 12],
  combo: [8, 24, 8],
  countdown: [10],
  gameover: [80, 60, 120],
  victory: [16, 40, 16, 40, 60],
};

export interface HapticSink {
  play(name: HapticName, nowMs: number): boolean;
}

export interface Haptics extends HapticSink {
  readonly supported: boolean;
  readonly enabled: boolean;
  setEnabled(enabled: boolean): void;
}

export type Vibrate = (pattern: readonly number[]) => boolean;

export interface HapticsDeps {
  /** Defaults to navigator.vibrate when the browser has it. */
  readonly vibrate?: Vibrate | null;
  readonly storage?: PrefsStorage | null;
  readonly minGapMs?: number;
}

const DEFAULT_GAP_MS = 50;

function browserVibrate(): Vibrate | null {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  if (nav === undefined || typeof nav.vibrate !== "function") return null;
  // Browsers refuse a vibration, and log an error, until a tap on the page has ended. A run
  // started on touch down plays its first buzz before that: it is skipped instead.
  return (pattern) => (nav.userActivation?.hasBeenActive === false ? false : nav.vibrate([...pattern]));
}

class VibrationHaptics implements Haptics {
  private on: boolean;
  private last = Number.NEGATIVE_INFINITY;
  private readonly vibrate: Vibrate | null;
  private readonly storage: PrefsStorage | null;
  private readonly gap: number;

  constructor(deps: HapticsDeps) {
    this.vibrate = deps.vibrate === undefined ? browserVibrate() : deps.vibrate;
    this.storage = deps.storage === undefined ? browserStorage() : deps.storage;
    this.gap = deps.minGapMs ?? DEFAULT_GAP_MS;
    this.on = loadFeelPrefs(this.storage).haptics;
  }

  get supported(): boolean {
    return this.vibrate !== null;
  }

  get enabled(): boolean {
    return this.on;
  }

  setEnabled(enabled: boolean): void {
    this.on = enabled;
    updateFeelPrefs(this.storage, { haptics: enabled });
  }

  play(name: HapticName, nowMs: number): boolean {
    if (this.vibrate === null || !this.on || nowMs - this.last < this.gap) return false;
    let accepted: boolean;
    try {
      accepted = this.vibrate(HAPTIC_PATTERNS[name]);
    } catch {
      return false;
    }
    this.last = nowMs;
    return accepted;
  }
}

export const createHaptics = (deps: HapticsDeps = {}): Haptics => new VibrationHaptics(deps);

let shared: Haptics | null = null;

/** One haptics switch for the whole page, so the site's toggle and every game agree. */
export function sharedHaptics(): Haptics {
  shared ??= createHaptics();
  return shared;
}
