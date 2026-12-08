import { describe, expect, test } from "bun:test";
import { encodeInputs, MAX_COORD, MIN_COORD, type InputEvent } from "@baton/engine";
import {
  CLOCK_TICKS,
  HANDOFF_PAUSE_TICKS,
  idealTick,
  LEAD_IN_TICKS,
  MAX_SCORE,
  passTheBatonGame as game,
  type PassState,
} from "../rules";
import { APPROACH_TICKS, HALF_WIDTH_CLASSES, PASSES } from "../rules-content";
import { TAP } from "../rules-scoring";
import { replay, seedOf, tapEvent } from "./helpers";

const INPUT_BUDGET_BYTES = 3800;
const TICK_RATE = 60;

function edgeTaps(seed: Uint8Array, side: 1 | -1): readonly InputEvent[] {
  let state: PassState = game.init(seed);
  const events: InputEvent[] = [];
  while (!game.isOver(state)) {
    const target = idealTick(state) + side * (state.halfWidths[state.pass] ?? 0);
    const tap = state.pass < PASSES && state.tick === target;
    if (tap) events.push(tapEvent(state.tick));
    state = game.step(state, tap ? [tapEvent(state.tick)] : []);
  }
  return events;
}

describe("definition", () => {
  test("declares the engine fields", () => {
    expect(game.id).toBe("pass-the-baton");
    expect(game.version).toBe(1);
    expect(game.tickRate).toBe(TICK_RATE);
    expect(game.maxTicks).toBe(CLOCK_TICKS);
    expect(game.maxScore).toBe(MAX_SCORE);
    expect(MAX_SCORE).toBe(PASSES * 100);
  });

  test("lasts about one minute", () => {
    const perfectTicks = LEAD_IN_TICKS + APPROACH_TICKS.reduce((a, b) => a + b, 0) + PASSES * HANDOFF_PAUSE_TICKS;
    expect(perfectTicks).toBe(3480);
    expect(perfectTicks / TICK_RATE).toBeGreaterThanOrEqual(55);
    expect(CLOCK_TICKS / TICK_RATE).toBeLessThanOrEqual(62);
    expect(CLOCK_TICKS - perfectTicks).toBeGreaterThanOrEqual(3 * TICK_RATE);
  });
});

describe("human limits", () => {
  test("never asks for more than 12 taps a second", () => {
    expect(game.minEventGapTicks).toBeGreaterThanOrEqual(5);
  });

  test("the tightest zone leaves at least 83 ms on each side", () => {
    expect(Math.min(...HALF_WIDTH_CLASSES)).toBeGreaterThanOrEqual(5);
  });

  test("every runner stays in view for at least 1.4 s before the line", () => {
    expect(Math.min(...APPROACH_TICKS)).toBeGreaterThanOrEqual(84);
  });

  test("leaves a pause of at least 0.4 s between two legs", () => {
    expect(HANDOFF_PAUSE_TICKS).toBeGreaterThanOrEqual(24);
  });

  test("allows ten taps per handoff before the input cap", () => {
    expect(game.maxEvents).toBeGreaterThanOrEqual(10 * PASSES);
  });

  test("a player always on the late edge of every zone still finishes all 24 handoffs", () => {
    const run = replay(seedOf(11), edgeTaps(seedOf(11), 1));
    expect(run.state.pass).toBe(PASSES);
    expect(game.isOver(run.state)).toBe(true);
    expect(run.score).toBeGreaterThan(0);
  });

  test("a player always on the early edge also finishes", () => {
    const run = replay(seedOf(12), edgeTaps(seedOf(12), -1));
    expect(run.state.pass).toBe(PASSES);
  });
});

describe("input size", () => {
  test("the worst legal input list stays under 3 800 bytes", () => {
    const events: InputEvent[] = Array.from({ length: game.maxEvents }, (_, i) => ({
      tick: i === 0 ? game.maxTicks - 1 - (game.maxEvents - 1) * game.minEventGapTicks : 0,
      code: 255,
      x: i % 2 === 0 ? MIN_COORD : MAX_COORD,
      y: i % 2 === 0 ? MAX_COORD : MIN_COORD,
    }));
    let tick = 0;
    const spaced = events.map((event, i) => {
      tick = i === 0 ? event.tick : tick + game.minEventGapTicks;
      return { ...event, tick };
    });
    expect(spaced[spaced.length - 1]!.tick).toBeLessThan(game.maxTicks);
    expect(encodeInputs(spaced).length).toBeLessThan(INPUT_BUDGET_BYTES);
  });

  test("a tap event never takes more than 9 bytes", () => {
    const worst = encodeInputs([{ tick: game.maxTicks - 1, code: TAP, x: MIN_COORD, y: MIN_COORD }]);
    expect(worst.length).toBeLessThanOrEqual(9);
    expect(game.maxEvents * 9).toBeLessThan(INPUT_BUDGET_BYTES);
  });
});
