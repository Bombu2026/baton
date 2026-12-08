import { describe, expect, test } from "bun:test";
import type { InputEvent } from "@baton/engine";
import { createAimChannel } from "../aim";
import { perfectThrow } from "../bot";
import { createRenderer, type RendererOptions } from "../render";
import { AIM_MAX, OUTCOME_RIM, OUTCOME_TIMEOUT, POWER_MAX, resolveShot } from "../rules-physics";
import {
  AIM_TIMEOUT_TICKS,
  currentCouple,
  MIN_AIM_TICKS,
  PHASE_AIM,
  PHASE_FLIGHT,
  PHASE_RESULT,
  suggestionBoxGame as game,
  type SuggestionState,
} from "../rules";
import { deepFreeze, seedFor, throwAt } from "./helpers";
import { fakeContext, fakeFactory, installPath2D } from "./fake-canvas";

function rimThrow(state: SuggestionState): InputEvent {
  const couple = currentCouple(state);
  const best = perfectThrow(couple);
  for (let delta = 1; delta < AIM_MAX; delta++) {
    for (const aim of [best.aim + delta, best.aim - delta]) {
      if (resolveShot(couple, aim, best.power).outcome === OUTCOME_RIM) return throwAt(state.tick, aim, best.power);
    }
  }
  throw new Error("no rim throw found");
}

function plannedThrow(state: SuggestionState, throwNo: number): InputEvent[] {
  if (throwNo === 10) return [];
  if (throwNo === 5) return [rimThrow(state)];
  if (throwNo === 8) return [throwAt(state.tick, AIM_MAX, POWER_MAX)];
  const best = perfectThrow(currentCouple(state));
  return [throwAt(state.tick, best.aim, best.power)];
}

function collectStates(): SuggestionState[] {
  const states: SuggestionState[] = [];
  let s = game.init(seedFor("render"));
  let throwNo = 0;
  while (!game.isOver(s)) {
    let events: InputEvent[] = [];
    if (s.phase === PHASE_AIM && s.tick - s.phaseTick === MIN_AIM_TICKS) {
      events = plannedThrow(s, throwNo);
      throwNo++;
    }
    s = game.step(s, events);
    if (s.tick % 7 === 0 || s.phase !== PHASE_FLIGHT) states.push(s);
  }
  states.push(s);
  return states;
}

installPath2D();

function quiet(factory = fakeFactory().factory): RendererOptions {
  let seed = 7;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return { sound: null, haptics: null, random, reducedMotion: false, factory };
}

describe("renderer", () => {
  const states = collectStates();

  test("the sample covers every phase and outcome", () => {
    const outcomes = new Set(states.map((s) => s.shot.outcome));
    expect(outcomes.size).toBe(5);
    expect(new Set(states.map((s) => s.phase)).size).toBe(4);
    expect(Math.max(...states.map((s) => s.tally.streak))).toBeGreaterThanOrEqual(4);
  });

  test("draws every sampled state without error and without touching it", () => {
    const channel = createAimChannel();
    const renderer = createRenderer(channel, quiet());
    const { ctx, calls } = fakeContext();
    for (const [i, s] of states.entries()) {
      channel.write(i % 3 === 0 ? { aim: (i % 7) * 20 - 60, power: 40 + (i % 13) * 20 } : null);
      const frozen = deepFreeze(s);
      const before = JSON.stringify(frozen);
      expect(() => renderer.draw(ctx, frozen, frozen.tick)).not.toThrow();
      expect(JSON.stringify(frozen)).toBe(before);
    }
    expect(calls.length).toBeGreaterThan(states.length * 200);
  });

  test("paints the static room layers once and keeps one layer per colleague", () => {
    const fake = fakeFactory();
    const renderer = createRenderer(createAimChannel(), quiet(fake.factory));
    const { ctx } = fakeContext();
    renderer.draw(ctx, states[0]!, states[0]!.tick);
    expect(fake.made()).toBe(6);
    for (const s of states.slice(1, 40)) renderer.draw(ctx, s, s.tick);
    expect(fake.made()).toBe(6);
  });

  test("shows the score, the batons left and the word of a clean throw", () => {
    const renderer = createRenderer(createAimChannel(), quiet());
    const result = states.find((s) => s.phase === PHASE_RESULT && s.tally.score > 0);
    expect(result).toBeDefined();
    if (result === undefined) return;
    const before = states[states.indexOf(result) - 1]!;
    const { ctx, texts } = fakeContext();
    renderer.draw(ctx, before, before.tick);
    renderer.draw(ctx, result, result.tick);
    expect(texts).toContain(String(result.tally.score));
    expect(texts.some((t) => t.includes("CLEAN"))).toBe(true);
    expect(texts).toContain(String(12 - result.throwIndex - 1));
  });

  test("shows the air conditioning and the miss word when a miss hits the floor", () => {
    const renderer = createRenderer(createAimChannel(), quiet());
    const missed = states.find((s) => s.phase === PHASE_RESULT && s.lastPoints === 0 && s.shot.outcome !== OUTCOME_TIMEOUT);
    expect(missed).toBeDefined();
    if (missed === undefined) return;
    const { ctx, texts } = fakeContext();
    renderer.draw(ctx, missed, missed.tick);
    renderer.draw(ctx, missed, missed.tick);
    expect(texts.some((t) => t.includes("MISSED"))).toBe(true);
    expect(texts.some((t) => t.includes("A/C"))).toBe(true);
  });

  test("draws the aim from the channel only while aiming", () => {
    const channel = createAimChannel();
    const renderer = createRenderer(channel, quiet());
    const aiming = game.init(seedFor("aim-line"));
    const silent = fakeContext();
    renderer.draw(silent.ctx, aiming, 0);
    expect(silent.texts.some((t) => t.endsWith("%"))).toBe(false);
    channel.write({ aim: 30, power: 150 });
    const drawn = fakeContext();
    renderer.draw(drawn.ctx, aiming, 0);
    expect(drawn.texts).toContain("50%");
    const flying = states.find((s) => s.phase === PHASE_FLIGHT);
    if (flying === undefined) throw new Error("no flight in the sample");
    const later = fakeContext();
    renderer.draw(later.ctx, flying, flying.tick);
    expect(later.texts.some((t) => t.endsWith("%"))).toBe(false);
    const late = { ...aiming, tick: AIM_TIMEOUT_TICKS - 10 };
    expect(() => renderer.draw(fakeContext().ctx, late, late.tick)).not.toThrow();
  });

  test("keeps painting the end card through the outro", () => {
    const renderer = createRenderer(createAimChannel(), quiet());
    const over = states.at(-1)!;
    expect(renderer.outroMs).toBeGreaterThan(3000);
    const { ctx, texts } = fakeContext();
    const frame = { state: over, previous: over, before: over, steps: [], inputs: [], tick: over.tick, alpha: 1, timeMs: 0, dtMs: 16, finished: true, finishedForMs: 2500 };
    renderer.drawFrame?.(ctx, frame);
    expect(texts).toContain("REVIEW COMPLETE");
    expect(texts).toContain(String(over.tally.score));
  });
});
