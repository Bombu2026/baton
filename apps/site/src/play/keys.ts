// What the game frame does with a key or a press, by the state it is in. Pure, so the rules that
// keep a run from being restarted mid-way are tested without a browser.

export type FrameState = 'idle' | 'ready' | 'playing' | 'result';

export interface KeyPress {
  readonly key: string;
  readonly repeat: boolean;
  readonly modified: boolean;
  /** The key lands in a field, a link or a button, which handle it themselves. */
  readonly typing: boolean;
}

/** A new run starts only from a frame that waits for one, and not before the replay guard ends. */
export function canStart(state: FrameState, nowMs: number, armedAtMs: number): boolean {
  if (state === 'ready') return true;
  return state === 'result' && nowMs >= armedAtMs;
}

/** Space starts a run while the frame waits. During a run it belongs to the game. */
export function spaceStarts(state: FrameState, press: KeyPress): boolean {
  if (state !== 'ready' && state !== 'result') return false;
  return press.key === ' ' && !press.repeat && !press.modified && !press.typing;
}

const SCROLL_KEYS: ReadonlySet<string> = new Set([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown']);

/** During a run, the keys the games use must not scroll the page under the player. */
export function holdsScroll(state: FrameState, press: KeyPress): boolean {
  return state === 'playing' && !press.typing && !press.modified && SCROLL_KEYS.has(press.key);
}
