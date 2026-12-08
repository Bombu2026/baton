import type { SoundSink } from '@baton/engine';

// The score climbs from zero when the result shows, with rising ticks and a chime as it lands:
// the count the games used to play on their own end cards, now done once, by the page.

const COUNT_MS = 800;
const TICK_GAP_MS = 70;

export interface CountUpOptions {
  readonly animate: boolean;
  readonly sound: SoundSink | null;
  readonly format: (value: number) => string;
}

const easeOut = (k: number): number => 1 - (1 - k) ** 3;

/** Counts `node` up to `target`. Returns a stop that shows the final value at once. */
export function countUp(node: HTMLElement, target: number, options: CountUpOptions): () => void {
  const { format, sound } = options;
  const land = (): void => {
    node.textContent = format(target);
  };
  if (!options.animate || target <= 0) {
    land();
    return () => undefined;
  }
  node.textContent = format(0);
  let origin = Number.NaN;
  let lastTick = Number.NEGATIVE_INFINITY;
  let handle = 0;
  const frame = (now: number): void => {
    if (Number.isNaN(origin)) origin = now;
    const k = Math.min(1, (now - origin) / COUNT_MS);
    node.textContent = format(Math.round(target * easeOut(k)));
    if (k >= 1) {
      handle = 0;
      sound?.play('good', { pitch: 1.5, volume: 0.9 });
      return;
    }
    if (now - lastTick >= TICK_GAP_MS) {
      lastTick = now;
      sound?.play('tick', { pitch: 1 + 0.5 * k, volume: 0.6 });
    }
    handle = requestAnimationFrame(frame);
  };
  handle = requestAnimationFrame(frame);
  return () => {
    if (handle !== 0) cancelAnimationFrame(handle);
    handle = 0;
    land();
  };
}
