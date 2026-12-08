import { describe, expect, test } from "bun:test";
import { LOGICAL_WIDTH } from "@baton/engine";
import {
  CEILING_Y,
  CENTER_TOLERANCE,
  FIRST_WALL_X,
  FLAP_VELOCITY,
  FLIGHT_TICKS,
  FLOOR_Y,
  FP,
  GRAVITY,
  MAX_FALL_SPEED,
  MAX_NEIGHBOR_DELTA,
  PLAYER_HALF,
  PLAYER_X,
  ROUND_HEIGHTS,
  ROUND_OPENINGS,
  WALL_COUNT,
  WALL_SPACING,
  WALL_WIDTH,
  WALLS_PER_ROUND,
  fly,
  isCentered,
  isCleared,
  isPastMiddle,
  openingOf,
  shuffleHeights,
  wallLeft,
} from "./rules-world";
import { seedOf } from "./test-support";

const TICK_RATE = 60;
const PLAYER_RIGHT = (PLAYER_X + PLAYER_HALF) * FP;

function firstTick(predicate: (flightTicks: number) => boolean): number {
  for (let f = 0; f <= FLIGHT_TICKS + 1000; f++) if (predicate(f)) return f;
  return -1;
}

const sorted = (values: readonly number[]): number[] => [...values].sort((a, b) => a - b);

describe("fixed content permuted by the seed", () => {
  test("six rounds of the same eight heights", () => {
    expect(ROUND_HEIGHTS.length).toBe(WALLS_PER_ROUND);
    expect(ROUND_OPENINGS.length * WALLS_PER_ROUND).toBe(WALL_COUNT);
    const heights = shuffleHeights(seedOf("content"));
    expect(heights.length).toBe(WALL_COUNT);
    for (let r = 0; r < ROUND_OPENINGS.length; r++) {
      const round = heights.slice(r * WALLS_PER_ROUND, (r + 1) * WALLS_PER_ROUND);
      expect(sorted(round)).toEqual(sorted(ROUND_HEIGHTS));
    }
  });

  test("the seed only changes the order", () => {
    const a = shuffleHeights(seedOf("a"));
    const b = shuffleHeights(seedOf("b"));
    expect(shuffleHeights(seedOf("a"))).toEqual(a);
    expect(a).not.toEqual(b);
    expect(sorted(a)).toEqual(sorted(b));
  });

  test("orders are well spread over 200 seeds", () => {
    const distinct = new Set<string>();
    const seenFirst = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const heights = shuffleHeights(seedOf(`spread/${i}`));
      distinct.add(heights.join(","));
      seenFirst.add(heights[0]!);
    }
    expect(distinct.size).toBe(200);
    expect(seenFirst.size).toBe(WALLS_PER_ROUND);
  });

  test("any order keeps neighbours within the bound", () => {
    expect(Math.max(...ROUND_HEIGHTS) - Math.min(...ROUND_HEIGHTS)).toBeLessThanOrEqual(MAX_NEIGHBOR_DELTA);
    for (let i = 0; i < 500; i++) {
      const heights = shuffleHeights(seedOf(`neighbours/${i}`));
      for (let w = 1; w < heights.length; w++) {
        expect(Math.abs(heights[w]! - heights[w - 1]!)).toBeLessThanOrEqual(MAX_NEIGHBOR_DELTA);
      }
    }
  });

  test("every gap leaves room above and below inside the duct", () => {
    const margin = 2 * PLAYER_HALF;
    for (const opening of ROUND_OPENINGS) {
      expect(Math.min(...ROUND_HEIGHTS) - opening / 2).toBeGreaterThanOrEqual(CEILING_Y + margin);
      expect(Math.max(...ROUND_HEIGHTS) + opening / 2).toBeLessThanOrEqual(FLOOR_Y - margin);
      expect(opening % 2).toBe(0);
      expect(opening).toBeGreaterThan(4 * PLAYER_HALF);
    }
  });

  test("openings narrow round by round, the same for every seed", () => {
    for (let w = 0; w < WALL_COUNT; w++) {
      expect(openingOf(w)).toBe(ROUND_OPENINGS[Math.floor(w / WALLS_PER_ROUND)]!);
      if (w > 0) expect(openingOf(w)).toBeLessThanOrEqual(openingOf(w - 1));
    }
  });
});

describe("geometry and timing", () => {
  test("the first three seconds of flight have no obstacle", () => {
    expect(firstTick((f) => wallLeft(0, f) < PLAYER_RIGHT)).toBeGreaterThan(3 * TICK_RATE);
    expect(wallLeft(0, 0)).toBe(FIRST_WALL_X * FP);
  });

  test("each partition is on screen two seconds before it reaches the PDG", () => {
    for (let w = 0; w < WALL_COUNT; w++) {
      const visible = firstTick((f) => wallLeft(w, f) < LOGICAL_WIDTH * FP);
      const reaching = firstTick((f) => wallLeft(w, f) < PLAYER_RIGHT);
      expect(reaching - visible).toBeGreaterThanOrEqual(2 * TICK_RATE);
    }
  });

  test("at most one partition can touch the PDG at a time", () => {
    expect(WALL_SPACING).toBeGreaterThanOrEqual(WALL_WIDTH + 2 * PLAYER_HALF);
  });

  test("all 48 passages fit in 90 s, a 49th would not", () => {
    expect(isCleared(WALL_COUNT - 1, FLIGHT_TICKS)).toBe(true);
    expect(isCleared(WALL_COUNT, FLIGHT_TICKS)).toBe(false);
  });

  test("the middle crosses the PDG before the back clears him", () => {
    const middle = firstTick((f) => isPastMiddle(0, f));
    const cleared = firstTick((f) => isCleared(0, f));
    expect(middle).toBe(243);
    expect(cleared).toBe(263);
    expect(firstTick((f) => isCleared(1, f)) - cleared).toBe(WALL_SPACING / 2);
  });

  test("centered means within the tolerance, inclusive", () => {
    expect(isCentered((300 + CENTER_TOLERANCE) * FP, 300)).toBe(true);
    expect(isCentered((300 - CENTER_TOLERANCE) * FP, 300)).toBe(true);
    expect(isCentered((300 + CENTER_TOLERANCE) * FP + 1, 300)).toBe(false);
  });

  test("fly integrates gravity then position, and a tap overrides the speed", () => {
    expect(fly({ y: 1000, vy: 0 }, false)).toEqual({ y: 1000 + GRAVITY, vy: GRAVITY });
    expect(fly({ y: 1000, vy: MAX_FALL_SPEED }, false)).toEqual({ y: 1000 + MAX_FALL_SPEED, vy: MAX_FALL_SPEED });
    expect(fly({ y: 9000, vy: 700 }, true)).toEqual({ y: 9000 - FLAP_VELOCITY, vy: -FLAP_VELOCITY });
  });
});
