import { describe, expect, test } from "bun:test";
import { encodeInputs, sha256, simulate, utf8 } from "@baton/engine";
import { DEFAULT_NOISE_SEED, DEFAULT_SPREAD, noisyBot, perfectBot, timingErrors } from "../bot";
import { idealTick, passTheBatonGame as game } from "../rules";
import { HALF_WIDTH_CLASSES, PASSES } from "../rules-content";
import { judgeEvents } from "../rules-events";
import { GRADE, passPoints, TAP } from "../rules-scoring";
import { percentile, playerSeedOf, replay, seedOf } from "./helpers";

describe("perfect bot", () => {
  test("reaches maxScore on 200 seeds", () => {
    for (let i = 0; i < 200; i++) {
      const seed = seedOf(i);
      const bot = perfectBot(seed);
      const run = replay(seed, bot.events);
      expect(run.score).toBe(game.maxScore);
      expect(game.isOver(run.state)).toBe(true);
      expect(run.state.grades.every((g) => g === GRADE.PERFECT)).toBe(true);
      expect(run.ticksRun).toBe(bot.ticks);
    }
  });

  test("taps exactly once per handoff, on the ideal tick", () => {
    const seed = seedOf(1);
    const bot = perfectBot(seed);
    expect(bot.events.length).toBe(PASSES);
    expect(bot.events.every((e) => e.code === TAP)).toBe(true);
    let state = game.init(seed);
    for (const event of bot.events) {
      while (state.tick < event.tick) state = game.step(state, []);
      expect(event.tick).toBe(idealTick(state));
      state = game.step(state, [event]);
    }
  });

  test("its inputs weigh far less than 3 800 bytes", () => {
    const bytes = encodeInputs(perfectBot(seedOf(2)).events).length;
    expect(bytes).toBeLessThan(200);
  });
});

describe("noisy bot", () => {
  test("is deterministic for a seed and a noise seed", () => {
    expect(noisyBot(seedOf(3))).toEqual(noisyBot(seedOf(3)));
  });

  test("scores clearly below the perfect bot but stays playable", () => {
    for (let i = 0; i < 20; i++) {
      const seed = seedOf(i);
      const run = replay(seed, noisyBot(seed).events);
      expect(run.score).toBeLessThan(game.maxScore);
      expect(run.score).toBeGreaterThan(1500);
    }
  });

  test("a wider spread scores lower", () => {
    const seed = seedOf(4);
    const tight = replay(seed, noisyBot(seed, { spread: 2 }).events).score;
    const loose = replay(seed, noisyBot(seed, { spread: 12 }).events).score;
    expect(loose).toBeLessThan(tight);
  });

  test("a different noise seed gives a different run", () => {
    const seed = seedOf(5);
    const a = noisyBot(seed, { noiseSeed: sha256(utf8("noise/a")) });
    const b = noisyBot(seed, { noiseSeed: sha256(utf8("noise/b")) });
    expect(a.events).not.toEqual(b.events);
  });

  test("rejects a negative or fractional spread", () => {
    expect(() => noisyBot(seedOf(6), { spread: -1 })).toThrow(RangeError);
    expect(() => noisyBot(seedOf(6), { spread: 1.5 })).toThrow(RangeError);
  });
});

describe("dispersion across player seeds", () => {
  const SEEDS = 1000;

  test("the perfect bot scores the same on 1 000 player seeds", () => {
    const scores = new Set<number>();
    for (let i = 0; i < SEEDS; i++) {
      const seed = playerSeedOf(i);
      scores.add(replay(seed, perfectBot(seed).events).score);
    }
    expect([...scores]).toEqual([game.maxScore]);
  });

  test("the same timing errors give the same score on 1 000 player seeds while they stay in the tight zone", () => {
    const scores = new Set<number>();
    for (let i = 0; i < SEEDS; i++) {
      const seed = playerSeedOf(i);
      scores.add(replay(seed, noisyBot(seed, { spread: 5 }).events).score);
    }
    expect(scores.size).toBe(1);
  });

  test("with larger errors, the seed only decides which of them hit a tight zone", () => {
    const tightest = Math.min(...HALF_WIDTH_CLASSES);
    const widest = Math.max(...HALF_WIDTH_CLASSES);
    const atRisk = timingErrors(DEFAULT_NOISE_SEED, DEFAULT_SPREAD).filter((e) => Math.abs(e) > tightest);
    const bound = atRisk.reduce((sum, e) => sum + passPoints(e, widest), 0);
    const scores: number[] = [];
    for (let i = 0; i < SEEDS; i++) {
      const seed = playerSeedOf(i);
      scores.push(replay(seed, noisyBot(seed).events).score);
    }
    scores.sort((a, b) => a - b);
    expect(scores[scores.length - 1]! - scores[0]!).toBeLessThanOrEqual(bound);
    expect(percentile(scores, 0.99) - percentile(scores, 0.01)).toBeLessThanOrEqual(0.05 * game.maxScore);
  });
});

describe("stolen inputs", () => {
  test("a perfect run replayed on another seed is rejected, and scores far lower even trimmed", () => {
    const scores: number[] = [];
    for (let i = 0; i < 200; i++) {
      const stolen = perfectBot(seedOf(i)).events;
      const victim = seedOf(i + 1000);
      const run = simulate(game, victim, stolen, game.maxTicks);
      const judged = judgeEvents(victim, stolen).score;
      if (run.ok) expect(run.value.score).toBe(judged);
      scores.push(judged);
    }
    const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
    expect(Math.max(...scores)).toBeLessThan(game.maxScore / 2);
    expect(mean).toBeLessThan(game.maxScore / 4);
  });
});
