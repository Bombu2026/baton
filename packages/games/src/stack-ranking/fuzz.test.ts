import { describe, expect, test } from "bun:test";
import { rngFromSeed, rngInt, simulate, type InputEvent, type RngState } from "@baton/engine";
import { COLS } from "./rules-board";
import { MAX_EVENTS, MAX_SCORE, MIN_EVENT_GAP_TICKS, stackRankingGame as game } from "./rules";
import { cellBound, playEvents, scoreBound, seedOf, unwrap } from "./test-helpers";

const GAMES = 2000;
const SLOW_MS = 60_000;
const MAX_CODE_DRAWN = 6;

interface Sample {
  readonly events: readonly InputEvent[];
  readonly rng: RngState;
}

// Even games press as fast as the engine allows, odd games wait a random extra delay.
function randomEvents(start: RngState, frantic: boolean): Sample {
  let rng = start;
  const draw = (n: number): number => {
    const r = rngInt(rng, n);
    rng = r.state;
    return r.value;
  };
  const jitter = frantic ? 1 : 1 + draw(30);
  const events: InputEvent[] = [];
  for (let tick = draw(20); tick < game.maxTicks && events.length < MAX_EVENTS; ) {
    events.push({ tick, code: draw(MAX_CODE_DRAWN), x: draw(360), y: draw(640) });
    tick += MIN_EVENT_GAP_TICKS + draw(jitter);
  }
  return { events, rng };
}

describe("input fuzz", () => {
  test(`${GAMES} random games never break the score bound or its links`, () => {
    let rng = rngFromSeed(seedOf("fuzz"));
    const bound = scoreBound();
    let best = 0;
    let replayed = 0;
    for (let i = 0; i < GAMES; i++) {
      const sample = randomEvents(rng, i % 2 === 0);
      rng = sample.rng;
      const seed = seedOf(`fuzz/${i}`);
      const { state, used } = playEvents(seed, sample.events);
      const links = cellBound(state.pieces);
      expect(state.score).toBeGreaterThanOrEqual(0);
      expect(state.score).toBeLessThanOrEqual(MAX_SCORE);
      expect(state.score % 100).toBe(0);
      expect(state.pieces).toBeLessThanOrEqual(bound.pieces);
      expect(state.rows * COLS).toBeLessThanOrEqual(links.cells);
      expect(state.score).toBeLessThanOrEqual(links.score);
      best = Math.max(best, state.score);
      if (i % 10 === 0) {
        const run = unwrap(simulate(game, seed, sample.events.slice(0, used), state.tick));
        expect(run.score).toBe(state.score);
        replayed++;
      }
    }
    expect(replayed).toBe(GAMES / 10);
    expect(best).toBeLessThan(MAX_SCORE);
  }, SLOW_MS);
});

describe("determinism", () => {
  test("the same seed and inputs give the same stateHash on every run", () => {
    let rng = rngFromSeed(seedOf("determinism"));
    const first: string[] = [];
    const samples: Sample[] = [];
    for (let i = 0; i < 100; i++) {
      const sample = randomEvents(rng, i % 3 === 0);
      rng = sample.rng;
      samples.push(sample);
    }
    const hashes = () =>
      samples.map((sample, i) => {
        const seed = seedOf(`determinism/${i}`);
        const { state, used } = playEvents(seed, sample.events);
        return unwrap(simulate(game, seed, sample.events.slice(0, used), state.tick)).stateHash;
      });
    first.push(...hashes());
    expect(hashes()).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
  }, SLOW_MS);
});
