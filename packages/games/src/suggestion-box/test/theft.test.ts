import { describe, expect, test } from "bun:test";
import { simulate, type InputEvent } from "@baton/engine";
import { perfectBot, perfectThrow } from "../bot";
import { COUPLES, OFFSET_MAX } from "../rules-content";
import { AIM_MAX, FP, OUTCOME_CLEAN, POWER_MAX, resolveShot } from "../rules-physics";
import { suggestionBoxGame as game, type SuggestionState } from "../rules";
import { seedFor } from "./helpers";

const PAIRS = 2000;

const replayScore = (seed: Uint8Array, events: readonly InputEvent[]): number => {
  const result = simulate(game, seed, events, game.maxTicks);
  if (!result.ok) throw new Error(`replay failed: ${result.error}`);
  return result.value.score;
};

// Plays recorded inputs from a given starting state, the way simulate does from init.
function playFrom(start: SuggestionState, events: readonly InputEvent[]): number {
  let s = start;
  let next = 0;
  while (!game.isOver(s) && s.tick < game.maxTicks) {
    const from = next;
    while (next < events.length && events[next]!.tick === s.tick) next++;
    s = game.step(s, events.slice(from, next));
  }
  return game.score(s);
}

describe("a perfect game copied under another key", () => {
  test(`never keeps its score under the other seed, on ${PAIRS} pairs`, () => {
    for (let i = 0; i < PAIRS; i++) {
      const events = perfectBot(seedFor(`theft/owner/${i}`)).events;
      expect(replayScore(seedFor(`theft/thief/${i}`), events)).toBeLessThan(game.maxScore);
    }
  }, 60_000);

  test(`never keeps its score even when both keys deal the same order, on ${PAIRS} pairs`, () => {
    // Two keys with the same order are cheap to find. Model that collision exactly: the
    // owner's order, the thief's own fine draws.
    for (let i = 0; i < PAIRS; i++) {
      const owner = game.init(seedFor(`collide/owner/${i}`));
      const thief: SuggestionState = { ...owner, offsets: game.init(seedFor(`collide/thief/${i}`)).offsets };
      const events = perfectBot(seedFor(`collide/owner/${i}`)).events;
      expect(playFrom(owner, events)).toBe(game.maxScore);
      expect(playFrom(thief, events)).toBeLessThan(game.maxScore);
    }
  }, 60_000);
});

describe("fine draws keep the game the same for everyone", () => {
  test("every couple keeps a clean throw inside the human range at every offset, pixel by pixel", () => {
    for (const base of COUPLES) {
      for (let px = -OFFSET_MAX; px <= OFFSET_MAX; px += FP / 4) {
        const couple = { ...base, boxX: base.boxX + px };
        const aim = perfectThrow(couple);
        expect(Math.abs(aim.aim)).toBeLessThanOrEqual(AIM_MAX);
        expect(aim.power).toBeGreaterThanOrEqual(0);
        expect(aim.power).toBeLessThanOrEqual(POWER_MAX);
        expect(resolveShot(couple, aim.aim, aim.power).outcome).toBe(OUTCOME_CLEAN);
      }
    }
  });

  test("the shift stays small next to the spread of the boxes, and the boxes stay on screen", () => {
    expect(OFFSET_MAX).toBe(24 * FP);
    for (const base of COUPLES) {
      expect(base.boxX - OFFSET_MAX).toBeGreaterThanOrEqual(40 * FP);
      expect(base.boxX + OFFSET_MAX).toBeLessThanOrEqual(324 * FP);
    }
  });
});
