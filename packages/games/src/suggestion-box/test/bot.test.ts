import { describe, expect, test } from "bun:test";
import { encodeInputs, simulate } from "@baton/engine";
import { noisyBot, perfectBot, perfectThrow } from "../bot";
import { COUPLES } from "../rules-content";
import { AIM_MAX, OUTCOME_CLEAN, POWER_MAX, resolveShot } from "../rules-physics";
import { suggestionBoxGame as game } from "../rules";
import { seedFor } from "./helpers";

const replayScore = (seed: Uint8Array, events: Parameters<typeof simulate>[2]): number => {
  const result = simulate(game, seed, events, game.maxTicks);
  if (!result.ok) throw new Error(`replay failed: ${result.error}`);
  return result.value.score;
};

describe("perfect throw", () => {
  test("every couple has a clean throw inside the human range", () => {
    for (const couple of COUPLES) {
      const aim = perfectThrow(couple);
      expect(Math.abs(aim.aim)).toBeLessThanOrEqual(AIM_MAX);
      expect(aim.power).toBeGreaterThanOrEqual(0);
      expect(aim.power).toBeLessThanOrEqual(POWER_MAX);
      expect(resolveShot(couple, aim.aim, aim.power).outcome).toBe(OUTCOME_CLEAN);
    }
  });

  test("lands closer to the centre than every other throw of the same power", () => {
    for (const couple of COUPLES) {
      const best = perfectThrow(couple);
      const offset = Math.abs(resolveShot(couple, best.aim, best.power).offset);
      for (const delta of [-1, 1]) {
        const other = resolveShot(couple, best.aim + delta, best.power);
        if (other.outcome === OUTCOME_CLEAN) expect(Math.abs(other.offset)).toBeGreaterThanOrEqual(offset);
      }
    }
  });
});

describe("reference robot", () => {
  test("reaches maxScore on 200 seeds, and its replay agrees", () => {
    for (let i = 0; i < 200; i++) {
      const seed = seedFor(`perfect/${i}`);
      const runBot = perfectBot(seed);
      expect(runBot.score).toBe(game.maxScore);
      expect(replayScore(seed, runBot.events)).toBe(game.maxScore);
    }
  });

  test("dispersion: the perfect robot makes the same score on 1 000 seeds", () => {
    const scores = new Set<number>();
    for (let i = 0; i < 1000; i++) scores.add(perfectBot(seedFor(`spread/${i}`)).score);
    expect([...scores]).toEqual([game.maxScore]);
  });

  test("a full game weighs far less than 3 800 bytes", () => {
    const runBot = perfectBot(seedFor("size"));
    expect(runBot.events.length).toBe(12);
    expect(encodeInputs(runBot.events).length).toBeLessThan(200);
  });

  test("the noisy robot scores less than the perfect one on average", () => {
    const scores = Array.from({ length: 100 }, (_, i) => noisyBot(seedFor(`noisy/${i}`), seedFor(`noisy-bot/${i}`)).score);
    const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
    expect(mean).toBeLessThan(game.maxScore * 0.8);
    expect(mean).toBeGreaterThan(10);
    expect(Math.max(...scores)).toBeLessThanOrEqual(game.maxScore);
  });
});

describe("stolen game", () => {
  test("the same inputs under another seed score far less", () => {
    const stolen: number[] = [];
    for (let i = 0; i < 20; i++) {
      const events = perfectBot(seedFor(`owner/${i}`)).events;
      for (let j = 0; j < 10; j++) stolen.push(replayScore(seedFor(`thief/${i}/${j}`), events));
    }
    const mean = stolen.reduce((a, b) => a + b, 0) / stolen.length;
    expect(mean).toBeLessThan(10);
    expect(Math.max(...stolen)).toBeLessThan(game.maxScore / 2);
  });
});
