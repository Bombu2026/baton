import { rngFromSeed, shuffle } from "@baton/engine";

// Fixed point: 1/256 of a logical pixel. Every rule below stays in 32-bit integers.
export const FP = 256;

// Timing, in ticks at 60 Hz.
export const READY_TICKS = 180;
export const FLIGHT_TICKS = 5400;

// Duct, in logical pixels (360 x 640 frame).
export const CEILING_Y = 64;
export const FLOOR_Y = 592;
export const PLAYER_X = 100;
export const PLAYER_HALF = 14;
export const START_Y = 328;

// Partitions, in logical pixels.
export const WALL_WIDTH = 52;
export const WALL_SPACING = 216;
export const FIRST_WALL_X = 560;
const ROUND_SHIFT = 3;
export const WALLS_PER_ROUND = 1 << ROUND_SHIFT;
export const ROUND_HEIGHTS: readonly number[] = Object.freeze([216, 248, 280, 312, 344, 376, 408, 440]);
export const ROUND_OPENINGS: readonly number[] = Object.freeze([176, 168, 160, 152, 144, 136]);
export const WALL_COUNT = WALLS_PER_ROUND * ROUND_OPENINGS.length;
export const MAX_NEIGHBOR_DELTA = 224;
export const CENTER_TOLERANCE = 12;

// Physics, in 1/256 pixel per tick.
export const SCROLL_SPEED = 512;
export const GRAVITY = 80;
export const FLAP_VELOCITY = 1536;
export const MAX_FALL_SPEED = 2560;

export const CRASH_NONE = 0;
export const CRASH_CEILING = 1;
export const CRASH_FLOOR = 2;
export const CRASH_PARTITION = 3;
export type CrashCause = typeof CRASH_NONE | typeof CRASH_CEILING | typeof CRASH_FLOOR | typeof CRASH_PARTITION;

export interface Body {
  readonly y: number;
  readonly vy: number;
}

const PLAYER_LEFT_FP = (PLAYER_X - PLAYER_HALF) * FP;
const PLAYER_RIGHT_FP = (PLAYER_X + PLAYER_HALF) * FP;
const PLAYER_HALF_FP = PLAYER_HALF * FP;

// The seed shuffles the same eight heights inside each round, and nothing else.
export function shuffleHeights(seed: Uint8Array): readonly number[] {
  let rng = rngFromSeed(seed);
  const heights: number[] = [];
  for (let round = 0; round < ROUND_OPENINGS.length; round++) {
    const drawn = shuffle(rng, ROUND_HEIGHTS);
    rng = drawn.state;
    heights.push(...drawn.items);
  }
  return Object.freeze(heights);
}

export function openingOf(wall: number): number {
  return ROUND_OPENINGS[wall >> ROUND_SHIFT] ?? ROUND_OPENINGS[ROUND_OPENINGS.length - 1]!;
}

export function wallLeft(wall: number, flightTicks: number): number {
  return (FIRST_WALL_X + wall * WALL_SPACING) * FP - flightTicks * SCROLL_SPEED;
}

export function isPastMiddle(wall: number, flightTicks: number): boolean {
  return wallLeft(wall, flightTicks) + (WALL_WIDTH >> 1) * FP <= PLAYER_X * FP;
}

export function isCleared(wall: number, flightTicks: number): boolean {
  return wallLeft(wall, flightTicks) + WALL_WIDTH * FP <= PLAYER_LEFT_FP;
}

export function isCentered(y: number, center: number): boolean {
  return Math.abs(y - center * FP) <= CENTER_TOLERANCE * FP;
}

export function fly(body: Body, tapped: boolean): Body {
  const vy = tapped ? -FLAP_VELOCITY : Math.min(body.vy + GRAVITY, MAX_FALL_SPEED);
  return { y: body.y + vy, vy };
}

// Touching an edge is safe. Overlapping by a single 1/256 pixel is a crash.
export function hitsPartition(y: number, left: number, center: number, opening: number): boolean {
  if (PLAYER_RIGHT_FP <= left || PLAYER_LEFT_FP >= left + WALL_WIDTH * FP) return false;
  const half = opening >> 1;
  return y - PLAYER_HALF_FP < (center - half) * FP || y + PLAYER_HALF_FP > (center + half) * FP;
}

// Only the next partition can overlap the PDG: the previous one is cleared, the one after is too far.
export function crashCauseAt(y: number, flightTicks: number, nextWall: number, heights: readonly number[]): CrashCause {
  if (y - PLAYER_HALF_FP < CEILING_Y * FP) return CRASH_CEILING;
  if (y + PLAYER_HALF_FP > FLOOR_Y * FP) return CRASH_FLOOR;
  const center = heights[nextWall];
  if (nextWall >= WALL_COUNT || center === undefined) return CRASH_NONE;
  return hitsPartition(y, wallLeft(nextWall, flightTicks), center, openingOf(nextWall)) ? CRASH_PARTITION : CRASH_NONE;
}
