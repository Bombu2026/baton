import { describe, expect, test } from "bun:test";
import {
  CLOCK_TICKS,
  HANDOFF_PAUSE_TICKS,
  idealTick,
  LEAD_IN_TICKS,
  legActive,
  MISS_PENALTY_TICKS,
  passTheBatonGame as game,
  remainingTicks,
  type PassState,
} from "../rules";
import { PASSES } from "../rules-content";
import { GRADE, TAP } from "../rules-scoring";
import { advanceTo, deepFreeze, seedOf, tapAt, tapEvent, withLegs } from "./helpers";

const legs = (approach: number, halfWidth: number): PassState => withLegs([approach], [halfWidth]);

describe("init", () => {
  test("starts at tick 0 with the first leg after the lead-in", () => {
    const state = game.init(seedOf(1));
    expect(state.tick).toBe(0);
    expect(state.pass).toBe(0);
    expect(state.score).toBe(0);
    expect(state.legStart).toBe(LEAD_IN_TICKS);
    expect(state.penaltyTicks).toBe(0);
    expect(state.lastResolvedAt).toBe(-1);
    expect(state.grades).toEqual(Array.from({ length: PASSES }, () => GRADE.NONE));
    expect(remainingTicks(state)).toBe(CLOCK_TICKS);
    expect(idealTick(state)).toBe(LEAD_IN_TICKS + state.approaches[0]!);
    expect(legActive(state)).toBe(false);
  });
});

describe("a handoff inside the zone", () => {
  test("a tap on the ideal tick scores 100 and starts the next leg after the pause", () => {
    const start = legs(100, 7);
    const ideal = idealTick(start);
    const state = tapAt(start, ideal);
    expect(state.score).toBe(100);
    expect(state.pass).toBe(1);
    expect(state.grades[0]).toBe(GRADE.PERFECT);
    expect(state.lastPoints).toBe(100);
    expect(state.lastError).toBe(0);
    expect(state.lastResolvedAt).toBe(ideal);
    expect(state.legStart).toBe(ideal + HANDOFF_PAUSE_TICKS);
    expect(state.streak).toBe(1);
    expect(state.tick).toBe(ideal + 1);
  });

  test("a tap two ticks late scores 86 and grades GOOD", () => {
    const start = legs(100, 7);
    const state = tapAt(start, idealTick(start) + 2);
    expect(state.score).toBe(86);
    expect(state.grades[0]).toBe(GRADE.GOOD);
    expect(state.lastError).toBe(2);
  });

  test("a tap early inside the zone grades EARLY and still scores", () => {
    const start = legs(100, 10);
    const state = tapAt(start, idealTick(start) - 9);
    expect(state.score).toBe(37);
    expect(state.grades[0]).toBe(GRADE.EARLY);
    expect(state.streak).toBe(0);
  });

  test("a tap on the last tick of the zone grades LATE", () => {
    const start = legs(100, 5);
    const state = tapAt(start, idealTick(start) + 5);
    expect(state.score).toBe(65);
    expect(state.grades[0]).toBe(GRADE.LATE);
  });
});

describe("a dropped baton", () => {
  test("a tap before the zone drops the baton, scores 0 and costs one second", () => {
    const start = legs(100, 5);
    const tick = idealTick(start) - 6;
    const state = tapAt(start, tick);
    expect(state.score).toBe(0);
    expect(state.pass).toBe(1);
    expect(state.grades[0]).toBe(GRADE.DROPPED);
    expect(state.penaltyTicks).toBe(MISS_PENALTY_TICKS);
    expect(state.lastError).toBe(-6);
    expect(state.lastResolvedAt).toBe(tick);
    expect(state.legStart).toBe(tick + HANDOFF_PAUSE_TICKS);
    expect(remainingTicks(state)).toBe(CLOCK_TICKS - state.tick - MISS_PENALTY_TICKS);
  });

  test("a runner who passes the zone untouched drops the baton", () => {
    const start = legs(100, 5);
    const ideal = idealTick(start);
    const lastChance = advanceTo(start, ideal + 5);
    expect(lastChance.pass).toBe(0);
    expect(legActive(lastChance)).toBe(true);
    const dropped = game.step(lastChance, []);
    expect(dropped.pass).toBe(1);
    expect(dropped.grades[0]).toBe(GRADE.DROPPED);
    expect(dropped.lastError).toBe(6);
    expect(dropped.lastResolvedAt).toBe(ideal + 6);
    expect(dropped.penaltyTicks).toBe(MISS_PENALTY_TICKS);
    expect(dropped.legStart).toBe(ideal + 6 + HANDOFF_PAUSE_TICKS);
  });
});

describe("ignored and live taps", () => {
  test("taps during the lead-in and the pause are ignored", () => {
    const start = legs(100, 7);
    const leadIn = tapAt(start, LEAD_IN_TICKS - 1);
    expect(game.serialize(leadIn)).toEqual(game.serialize(advanceTo(start, LEAD_IN_TICKS)));
    const handed = tapAt(start, idealTick(start));
    const paused = tapAt(handed, handed.legStart - 1);
    expect(game.serialize(paused)).toEqual(game.serialize(advanceTo(handed, handed.legStart)));
  });

  test("the leg is live from its first tick", () => {
    const start = legs(100, 7);
    const early = tapAt(start, LEAD_IN_TICKS);
    expect(early.pass).toBe(1);
    expect(early.grades[0]).toBe(GRADE.DROPPED);
  });

  test("other input codes are ignored", () => {
    const start = legs(100, 7);
    const ideal = idealTick(start);
    const state = tapAt(start, ideal, TAP + 1);
    expect(state.pass).toBe(0);
    expect(state.score).toBe(0);
  });

  test("two taps on the same tick count once", () => {
    const start = advanceTo(legs(100, 7), LEAD_IN_TICKS + 100);
    const state = game.step(start, [tapEvent(start.tick), tapEvent(start.tick)]);
    expect(state.pass).toBe(1);
    expect(state.score).toBe(100);
  });
});

describe("streaks", () => {
  test("PERFECT and GOOD extend the streak, anything else resets it", () => {
    let state = legs(100, 10);
    const offsets = [0, 2, -1, 6, 0, 0, 0];
    const streaks: number[] = [];
    for (const offset of offsets) {
      state = tapAt(state, idealTick(state) + offset);
      streaks.push(state.streak);
    }
    expect(streaks).toEqual([1, 2, 3, 0, 1, 2, 3]);
    expect(state.bestStreak).toBe(3);
  });
});

describe("end of game", () => {
  test("ends one pause after the 24th handoff", () => {
    let state = legs(100, 7);
    for (let i = 0; i < PASSES; i++) {
      expect(game.isOver(state)).toBe(false);
      state = tapAt(state, idealTick(state));
    }
    expect(state.score).toBe(2400);
    expect(game.isOver(state)).toBe(false);
    const ended = advanceTo(state, state.legStart);
    expect(game.isOver(ended)).toBe(true);
    expect(game.score(ended)).toBe(2400);
  });

  test("ends when the clock runs out, even with handoffs left", () => {
    let state = game.init(seedOf(3));
    while (!game.isOver(state)) state = game.step(state, []);
    expect(remainingTicks(state)).toBeLessThanOrEqual(0);
    expect(state.pass).toBeLessThan(PASSES);
    expect(state.score).toBe(0);
    expect(state.tick).toBeLessThanOrEqual(game.maxTicks);
  });

  test("a step after the end changes nothing", () => {
    let state = game.init(seedOf(4));
    while (!game.isOver(state)) state = game.step(state, []);
    expect(game.step(state, [tapEvent(state.tick)])).toBe(state);
  });
});

describe("purity", () => {
  test("step never mutates the state it receives", () => {
    let state = deepFreeze(game.init(seedOf(5)));
    const before = game.serialize(state);
    const next = tapAt(state, idealTick(state));
    expect(game.serialize(state)).toEqual(before);
    state = deepFreeze(next);
    expect(() => tapAt(state, state.legStart + 1)).not.toThrow();
  });

  test("the clock loses one tick per step", () => {
    const state = game.init(seedOf(6));
    expect(remainingTicks(game.step(state, []))).toBe(CLOCK_TICKS - 1);
  });

  test("serialize covers the counters and the dealt content", () => {
    const state = game.init(seedOf(8));
    const words = game.serialize(state);
    expect(words).toBeInstanceOf(Int32Array);
    expect(words.length).toBe(10 + 3 * PASSES);
    expect([...words.slice(10, 10 + PASSES)]).toEqual([...state.approaches]);
    expect([...words.slice(10 + PASSES, 10 + 2 * PASSES)]).toEqual([...state.halfWidths]);
  });
});
