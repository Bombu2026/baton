import { describe, expect, test } from "bun:test";
import { perfectThrow } from "../bot";
import { detectEvents } from "../feel";
import { CLEAN_HALF, FP, OUTCOME_CLEAN, OUTCOME_MISS, RIM_HALF } from "../rules-physics";
import { AIM_TIMEOUT_TICKS, currentCouple, MIN_AIM_TICKS, PHASE_AIM, PHASE_FLIGHT, PHASE_RESULT, suggestionBoxGame as game, type SuggestionState } from "../rules";
import { BOX, batonView, boxPlace, FLOOR_Y, NEAR_LEN, FAR_LEN, LX, LY } from "../view";
import { seedFor, throwAt } from "./helpers";

const SEED = seedFor("view");

function run(state: SuggestionState, ticks: number): SuggestionState {
  let s = state;
  for (let i = 0; i < ticks; i++) s = game.step(s, []);
  return s;
}

function launched(aimShift = 0, powerShift = 0): SuggestionState {
  const ready = run(game.init(SEED), MIN_AIM_TICKS);
  const best = perfectThrow(currentCouple(ready));
  return game.step(ready, [throwAt(ready.tick, best.aim + aimShift, best.power + powerShift)]);
}

const wrapped = (a: number): number => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

describe("what the player sees is what the rules score", () => {
  test("the top face spans the rim window and the slot the clean window", () => {
    expect(BOX.topHalf * FP).toBe(RIM_HALF);
    expect(BOX.slotHalf * FP).toBe(CLEAN_HALF);
  });

  test("the box sits at the couple of this throw, offset included", () => {
    const s = game.init(SEED);
    const couple = currentCouple(s);
    expect(boxPlace(s, 0)).toEqual({ x: couple.boxX / FP, top: couple.boxTop / FP, wind: couple.wind, moving: 0 });
  });

  test("the baton leaves from the launch point and reaches the slot at the crossing tick", () => {
    const flying = launched();
    expect(flying.phase).toBe(PHASE_FLIGHT);
    const box = boxPlace(flying, 0);
    const start = batonView(flying, 0, box);
    expect(start.mode).toBe("flying");
    expect(start.x).toBeCloseTo(LX, 6);
    expect(start.y).toBeCloseTo(LY, 6);
    expect(start.length).toBeCloseTo(NEAR_LEN, 6);
    const atCross = run(flying, flying.shot.crossTick - 1);
    expect(atCross.phase).toBe(PHASE_FLIGHT);
    const end = batonView(atCross, 1, box);
    expect(end.x).toBeCloseTo(box.x + flying.shot.offset / FP, 6);
    expect(end.y).toBeGreaterThanOrEqual(box.top);
    expect(end.y).toBeLessThan(box.top + 12);
    expect(end.length).toBeCloseTo(FAR_LEN, 6);
    expect(wrapped(end.angle)).toBeCloseTo(Math.PI / 2, 6);
    expect(end.clipBelow).toBe(box.top);
  });

  test("a clean throw stays planted in the slot, clipped by the opening", () => {
    const flying = launched();
    const landed = run(flying, flying.shot.flightTicks + 10);
    expect(landed.phase).toBe(PHASE_RESULT);
    expect(landed.shot.outcome).toBe(OUTCOME_CLEAN);
    const box = boxPlace(landed, 0);
    const view = batonView(landed, 0, box);
    expect(view.mode).toBe("planted");
    expect(view.clipBelow).toBe(box.top);
    expect(view.y).toBeLessThan(box.top);
  });

  test("a miss falls to the floor and ends lying there", () => {
    const flying = launched(60, 0);
    expect(flying.shot.outcome).toBe(OUTCOME_MISS);
    const landed = run(flying, flying.shot.flightTicks + 30);
    const view = batonView(landed, 0, boxPlace(landed, 0));
    expect(view.mode).toBe("lying");
    expect(view.y).toBeCloseTo(FLOOR_Y, 6);
  });

  test("the lift carries the box to its new place within a third of a second", () => {
    const flying = launched();
    const next = run(flying, flying.shot.flightTicks + 42);
    expect(next.phase).toBe(PHASE_AIM);
    expect(next.throwIndex).toBe(1);
    expect(boxPlace(next, 0).moving).toBeGreaterThan(0.9);
    expect(boxPlace(run(next, 21), 0).moving).toBe(0);
    expect(boxPlace(run(next, 21), 0).x).toBe(currentCouple(next).boxX / FP);
  });
});

describe("event detector", () => {
  test("names the launch, the landing, the next box and the end", () => {
    const ready = run(game.init(SEED), MIN_AIM_TICKS);
    const flying = launched();
    expect(detectEvents(ready, flying)).toEqual([{ kind: "launch", power: flying.shot.power }]);
    const before = run(flying, flying.shot.flightTicks - 1);
    const landed = game.step(before, []);
    const land = detectEvents(before, landed);
    expect(land).toHaveLength(1);
    expect(land[0]).toMatchObject({ kind: "land", outcome: OUTCOME_CLEAN, points: 3, streak: 1, lostStreak: 0 });
    const lastResult = run(landed, 41);
    expect(detectEvents(lastResult, game.step(lastResult, []))).toEqual([{ kind: "next" }]);
    const nearEnd = { ...lastResult, throwIndex: 11 };
    const over = game.step(nearEnd, []);
    expect(detectEvents(nearEnd, over)).toEqual([{ kind: "over", score: over.tally.score }]);
  });

  test("warns at three, two and one second left, once each", () => {
    let s = game.init(SEED);
    const warnings: number[] = [];
    for (let i = 0; i < AIM_TIMEOUT_TICKS - 1; i++) {
      const next = game.step(s, []);
      for (const e of detectEvents(s, next)) if (e.kind === "warn") warnings.push(e.secondsLeft);
      s = next;
    }
    expect(warnings).toEqual([3, 2, 1]);
  });
});
