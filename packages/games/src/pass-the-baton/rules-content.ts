import { rngFromSeed, shuffle } from "@baton/engine";

export const PASSES = 24;

// Ticks from the moment a runner sets off to the moment the baton crosses the white line.
// The track length is fixed, so each duration is one approach speed. 84 to 153 ticks, step 3.
export const APPROACH_TICKS: readonly number[] = Object.freeze([
  84, 87, 90, 93, 96, 99, 102, 105, 108, 111, 114, 117,
  120, 123, 126, 129, 132, 135, 138, 141, 144, 147, 150, 153,
]);

// Half-width of the handoff zone, in ticks on each side of the ideal tick.
export const HALF_WIDTH_CLASSES: readonly number[] = Object.freeze([5, 7, 10]);

const PASSES_PER_WIDTH = PASSES / HALF_WIDTH_CLASSES.length;

export const HALF_WIDTH_DECK: readonly number[] = Object.freeze(
  HALF_WIDTH_CLASSES.flatMap((width) => Array.from({ length: PASSES_PER_WIDTH }, () => width)),
);

export interface Legs {
  readonly approaches: readonly number[];
  readonly halfWidths: readonly number[];
}

// The seed only permutes the fixed content: every player faces the same multiset of legs.
export function dealLegs(seed: Uint8Array): Legs {
  const speeds = shuffle(rngFromSeed(seed), APPROACH_TICKS);
  const widths = shuffle(speeds.state, HALF_WIDTH_DECK);
  return { approaches: speeds.items, halfWidths: widths.items };
}
