import { describe, expect, test } from "bun:test";
import { checkEvents, simulate } from "@baton/engine";
import { boardFrom, playEvents, seedOf, unwrap } from "./test-helpers";
import { bestPlan, noisyBot, referenceBot } from "./bot";
import { CODE_DROP, CODE_LEFT, CODE_RIGHT, DURATION_TICKS, MAX_EVENTS, stackRankingGame as game } from "./rules";
import { spawnPiece } from "./rules-board";
import { SHAFT_2, SHAFT_4 } from "./rules-pieces";

const SEEDS = 200;
const SLOW_MS = 60_000;
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("reference bot", () => {
  test("picks the placement that files a row", () => {
    const state = { ...game.init(seedOf("plan")), board: boardFrom(["######.."]), piece: spawnPiece(SHAFT_2) };
    const plan = bestPlan(state.board, state.piece);
    expect(plan[plan.length - 1]).toBe(CODE_DROP);
    expect(plan.filter((c) => c === CODE_RIGHT)).toHaveLength(3);
    expect(plan).not.toContain(CODE_LEFT);
  });

  test("lays a long shaft flat on an empty floor", () => {
    const plan = bestPlan(boardFrom([]), spawnPiece(SHAFT_4));
    expect(plan[plan.length - 1]).toBe(CODE_DROP);
    expect(plan.length).toBeLessThanOrEqual(3);
  });

  test(`plays ${SEEDS} seeds to the final whistle with valid replays`, () => {
    const scores: number[] = [];
    for (let i = 0; i < SEEDS; i++) {
      const seed = seedOf(`bot/${i}`);
      const run = referenceBot(seed);
      expect(run.events.length).toBeLessThanOrEqual(MAX_EVENTS);
      expect(checkEvents(game, run.events, DURATION_TICKS)).toBeNull();
      const replay = unwrap(simulate(game, seed, run.events, DURATION_TICKS));
      expect(replay.ticksRun).toBe(DURATION_TICKS);
      expect(replay.state.over).toBe(false);
      expect(replay.score).toBe(run.score);
      scores.push(replay.score);
    }
    expect(Math.min(...scores)).toBeGreaterThanOrEqual(3000);
    expect(mean(scores)).toBeGreaterThan(4000);
    expect(Math.max(...scores)).toBeLessThan(game.maxScore);
  }, SLOW_MS);
});

describe("noisy bot", () => {
  test("produces valid replays and scores below the reference", () => {
    const honest: number[] = [];
    const noisy: number[] = [];
    for (let i = 0; i < 40; i++) {
      const seed = seedOf(`noisy/${i}`);
      const run = noisyBot(seed, seedOf(`noise/${i}`));
      expect(checkEvents(game, run.events, run.ticks)).toBeNull();
      expect(unwrap(simulate(game, seed, run.events, run.ticks)).score).toBe(run.score);
      noisy.push(run.score);
      honest.push(referenceBot(seed).score);
    }
    expect(mean(noisy)).toBeLessThan(mean(honest));
    expect(noisyBot(seedOf("noisy/0"), seedOf("noise/0"))).toEqual(noisyBot(seedOf("noisy/0"), seedOf("noise/0")));
  }, SLOW_MS);
});

describe("stolen game", () => {
  test("the same inputs on another seed score far less", () => {
    const honest: number[] = [];
    const stolen: number[] = [];
    for (let i = 0; i < 40; i++) {
      const run = referenceBot(seedOf(`victim/${i}`));
      honest.push(run.score);
      stolen.push(playEvents(seedOf(`thief/${i}`), run.events).state.score);
    }
    expect(mean(stolen)).toBeLessThan(mean(honest) * 0.35);
  }, SLOW_MS);
});
