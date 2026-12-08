import { describe, expect, test } from "bun:test";
import { encodeInputs, simulate, type InputEvent } from "@baton/engine";
import { noisyBot, planFlight, referenceBot } from "./bot";
import {
  FLIGHT_TICKS,
  helicopterMoneyGame as game,
  initHeli,
  MAX_SCORE,
  PHASE_CRASHED,
  PHASE_TIME_UP,
  READY_TICKS,
  stepHeli,
  type HeliState,
} from "./rules";
import { ROUND_HEIGHTS, WALL_COUNT } from "./rules-world";
import { playLoose, seedOf } from "./test-support";

const DISPERSION_SEEDS = 1000;
const CRASH_FREE_SEEDS = 200;
const MAX_INPUT_BYTES = 3800;
const HEAVY_TIMEOUT_MS = 120_000;

interface Played {
  readonly seed: Uint8Array;
  readonly events: readonly InputEvent[];
  readonly score: number;
  readonly phase: number;
  readonly bytes: number;
}

function playReference(index: number): Played {
  const seed = seedOf(`reference/${index}`);
  const run = referenceBot(seed);
  const result = simulate(game, seed, run.events, run.ticks);
  if (!result.ok) throw new Error(`seed ${index}: ${result.error}`);
  const { state } = result.value;
  return { seed, events: run.events, score: result.value.score, phase: state.phase, bytes: encodeInputs(run.events).length };
}

let cache: readonly Played[] | null = null;
function referenceGames(): readonly Played[] {
  cache ??= Array.from({ length: DISPERSION_SEEDS }, (_, i) => playReference(i));
  return cache;
}

function playFrom(start: HeliState, events: readonly InputEvent[]): HeliState {
  let state = start;
  let next = 0;
  while (!game.isOver(state)) {
    const tick = state.tick;
    const now = events.filter((event) => event.tick === tick);
    next += now.length;
    state = stepHeli(state, now);
  }
  expect(next).toBe(events.length);
  return state;
}

describe("reference robot", () => {
  test("finishes 200 games without a crash, at the maximum", () => {
    for (const played of referenceGames().slice(0, CRASH_FREE_SEEDS)) {
      expect(played.phase).toBe(PHASE_TIME_UP);
      expect(played.score).toBe(MAX_SCORE);
    }
  }, HEAVY_TIMEOUT_MS);

  test("dispersion over 1000 seeds stays under 1 % of the maximum", () => {
    const scores = referenceGames().map((played) => played.score);
    const spread = Math.max(...scores) - Math.min(...scores);
    expect(scores.length).toBe(DISPERSION_SEEDS);
    expect(spread).toBeLessThan(MAX_SCORE / 100);
    expect(Math.min(...scores)).toBe(MAX_SCORE);
  }, HEAVY_TIMEOUT_MS);

  test("a complete game encodes well under 3 800 bytes", () => {
    const largest = Math.max(...referenceGames().map((played) => played.bytes));
    expect(largest).toBeLessThan(MAX_INPUT_BYTES);
  }, HEAVY_TIMEOUT_MS);

  test("clears the hardest orders: extremes alternating at every partition", () => {
    const low = Math.min(...ROUND_HEIGHTS);
    const high = Math.max(...ROUND_HEIGHTS);
    const orders = [0, 1].map((phase) =>
      Array.from({ length: WALL_COUNT }, (_, i) => ((i + phase) % 2 === 0 ? low : high)),
    );
    for (const heights of orders) {
      const start: HeliState = { ...initHeli(seedOf("worst")), heights };
      const events = planFlight(start);
      expect(events).not.toBeNull();
      const end = playFrom(start, events ?? []);
      expect(end.phase).toBe(PHASE_TIME_UP);
      expect(end.score).toBe(MAX_SCORE);
    }
  }, HEAVY_TIMEOUT_MS);

  test("a stolen game (same inputs, other seed) crashes early", () => {
    const games = referenceGames().slice(0, 100);
    for (let i = 0; i < games.length; i++) {
      const owner = games[i]!;
      const thief = games[(i + 1) % games.length]!;
      const stolen = playLoose(game, thief.seed, owner.events);
      expect(stolen.state.phase).toBe(PHASE_CRASHED);
      expect(stolen.state.score).toBeLessThan(MAX_SCORE / 4);
      expect(simulate(game, thief.seed, owner.events, game.maxTicks).ok).toBe(false);
    }
  }, HEAVY_TIMEOUT_MS);
});

describe("noisy robot", () => {
  test("plays valid games that never beat the reference", () => {
    for (let i = 0; i < 40; i++) {
      const seed = seedOf(`noisy/${i}`);
      const run = noisyBot(seed, seedOf(`noisy-bot/${i}`));
      const result = simulate(game, seed, run.events, run.ticks);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.value.score).toBeLessThanOrEqual(MAX_SCORE);
      expect(result.value.ticksRun).toBeLessThanOrEqual(READY_TICKS + FLIGHT_TICKS);
    }
  }, HEAVY_TIMEOUT_MS);

  test("timing noise costs points on average", () => {
    const scores = Array.from({ length: 30 }, (_, i) => {
      const seed = seedOf(`noisy-mean/${i}`);
      const run = noisyBot(seed, seedOf(`noisy-mean-bot/${i}`));
      return playLoose(game, seed, run.events).state.score;
    });
    const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    expect(mean).toBeLessThan(MAX_SCORE);
    expect(mean).toBeGreaterThan(0);
  }, HEAVY_TIMEOUT_MS);

  test("zero noise plays like the reference", () => {
    const seed = seedOf("noisy-zero");
    const run = noisyBot(seed, seedOf("noisy-zero-bot"), 0);
    expect(playLoose(game, seed, run.events).state.score).toBe(MAX_SCORE);
  }, HEAVY_TIMEOUT_MS);
});
