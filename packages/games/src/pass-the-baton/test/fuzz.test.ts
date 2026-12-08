import { describe, expect, test } from "bun:test";
import { rngFromSeed, rngInt, sha256, utf8, type InputEvent, type RngState } from "@baton/engine";
import { idealTick, passTheBatonGame as game, type PassState } from "../rules";
import { PASSES } from "../rules-content";
import { judgeEvents } from "../rules-events";
import { GRADE, passPoints, TAP } from "../rules-scoring";
import { replay, seedOf } from "./helpers";

const GAMES = 2000;
const AIM_SPREAD = 15;
const PERCENT = 100;

interface Draw {
  readonly rng: RngState;
  readonly value: number;
}

const draw = (rng: RngState, n: number): Draw => {
  const r = rngInt(rng, n);
  return { rng: r.state, value: r.value };
};

type Mode = "mash" | "aim" | "sparse";
const MODES: readonly Mode[] = ["mash", "aim", "sparse"];

function wantsTap(mode: Mode, state: PassState, rng: RngState, aimAt: number): Draw {
  if (mode === "aim") return { rng, value: state.tick === aimAt ? 1 : 0 };
  const roll = draw(rng, PERCENT);
  const chance = mode === "mash" ? 25 : 2;
  return { rng: roll.rng, value: roll.value < chance ? 1 : 0 };
}

function randomGame(seed: Uint8Array, mode: Mode, rngStart: RngState): { events: InputEvent[]; rng: RngState } {
  let state = game.init(seed);
  let rng = rngStart;
  let aimPass = -1;
  let aimAt = -1;
  const events: InputEvent[] = [];
  while (!game.isOver(state)) {
    if (state.pass !== aimPass) {
      const offset = draw(rng, 2 * AIM_SPREAD + 1);
      rng = offset.rng;
      aimPass = state.pass;
      aimAt = idealTick(state) + offset.value - AIM_SPREAD;
    }
    const decision = wantsTap(mode, state, rng, aimAt);
    rng = decision.rng;
    const last = events[events.length - 1];
    const spaced = last === undefined || state.tick - last.tick >= game.minEventGapTicks;
    const tap = decision.value === 1 && spaced && events.length < game.maxEvents;
    const code = mode === "mash" && state.tick % 7 === 0 ? TAP + 1 : TAP;
    const batch = tap ? [{ tick: state.tick, code, x: state.tick % 360, y: state.tick % 640 }] : [];
    events.push(...batch);
    state = game.step(state, batch);
  }
  return { events, rng };
}

function pointsFromGrades(state: PassState): number {
  return state.grades.filter((g) => g !== GRADE.NONE && g !== GRADE.DROPPED).length;
}

describe("fuzz: 2 000 random games", () => {
  test("no input sequence beats maxScore, every game ends, the event judge agrees", () => {
    let rng = rngFromSeed(sha256(utf8("pass-the-baton/fuzz")));
    let best = 0;
    for (let i = 0; i < GAMES; i++) {
      const seed = seedOf(10_000 + i);
      const sample = randomGame(seed, MODES[i % MODES.length]!, rng);
      rng = sample.rng;
      const run = replay(seed, sample.events);
      expect(run.score).toBeGreaterThanOrEqual(0);
      expect(run.score).toBeLessThanOrEqual(game.maxScore);
      expect(game.isOver(run.state)).toBe(true);
      expect(run.ticksRun).toBeLessThanOrEqual(game.maxTicks);
      expect(run.score).toBeLessThanOrEqual(pointsFromGrades(run.state) * 100);
      const judged = judgeEvents(seed, sample.events);
      expect(judged.score).toBe(run.score);
      expect(judged.passes).toBe(run.state.pass);
      expect(judged.penaltyTicks).toBe(run.state.penaltyTicks);
      expect(judged.grades).toEqual(run.state.grades);
      best = Math.max(best, run.score);
    }
    expect(best).toBeGreaterThan(0);
  });
});

describe("event judge", () => {
  test("scores an empty run as zero", () => {
    const judged = judgeEvents(seedOf(1), []);
    const run = replay(seedOf(1), []);
    expect(judged.score).toBe(0);
    expect(judged.passes).toBe(run.state.pass);
    expect(judged.penaltyTicks).toBe(run.state.penaltyTicks);
  });

  test("matches the tick-by-tick rules on hand-made edge cases", () => {
    const seed = seedOf(2);
    const start = game.init(seed);
    const ideal = idealTick(start);
    const width = start.halfWidths[0]!;
    const cases: readonly (readonly InputEvent[])[] = [
      [{ tick: 0, code: TAP, x: 0, y: 0 }],
      [{ tick: ideal - width - 1, code: TAP, x: 0, y: 0 }],
      [{ tick: ideal + width, code: TAP, x: 0, y: 0 }],
      [{ tick: ideal + width + 1, code: TAP, x: 0, y: 0 }],
      [{ tick: ideal, code: 9, x: 0, y: 0 }],
    ];
    for (const events of cases) {
      const run = replay(seed, events);
      const judged = judgeEvents(seed, events);
      expect(judged.score).toBe(run.score);
      expect(judged.grades).toEqual(run.state.grades);
      expect(judged.penaltyTicks).toBe(run.state.penaltyTicks);
    }
    expect(judgeEvents(seed, cases[2]!).score).toBe(passPoints(width, width));
  });

  test("ignores taps once all 24 handoffs are done", () => {
    const seed = seedOf(3);
    let state = game.init(seed);
    const events: InputEvent[] = [];
    while (state.pass < PASSES) {
      const tick = idealTick(state);
      while (state.tick < tick) state = game.step(state, []);
      events.push({ tick, code: TAP, x: 0, y: 0 });
      state = game.step(state, [events[events.length - 1]!]);
    }
    events.push({ tick: state.tick + 5, code: TAP, x: 0, y: 0 });
    expect(judgeEvents(seed, events).score).toBe(game.maxScore);
  });
});
