import { describe, expect, test } from "bun:test";
import { checkEvents, encodeInputs, MIN_COORD, simulate, type InputEvent } from "@baton/engine";
import {
  CODE_DROP,
  DURATION_TICKS,
  GRAVITY_TIERS,
  LINE_SCORES,
  MAX_EVENTS,
  MAX_SCORE,
  MIN_EVENT_GAP_TICKS,
  MIN_GRAVITY_INTERVAL,
  stackRankingGame as game,
} from "./rules";
import { scoreBound, seedOf } from "./test-helpers";

const INPUT_BUDGET_BYTES = 3800;
const SECONDS = DURATION_TICKS / game.tickRate;
const VARINT_ONE_BYTE_MAX = 127;

describe("definition", () => {
  test("declares every field of the engine contract", () => {
    expect(game.id).toBe("stack-ranking");
    expect(game.version).toBe(1);
    expect(game.tickRate).toBe(60);
    expect(game.maxTicks).toBe(5400);
    expect(game.maxTicks).toBe(DURATION_TICKS);
    expect(game.maxScore).toBe(MAX_SCORE);
    expect(game.minEventGapTicks).toBe(MIN_EVENT_GAP_TICKS);
    expect(game.maxEvents).toBe(MAX_EVENTS);
  });

  test("gravity tiers start at zero, follow the clock and only tighten", () => {
    expect(GRAVITY_TIERS[0]!.fromTick).toBe(0);
    for (let i = 1; i < GRAVITY_TIERS.length; i++) {
      expect(GRAVITY_TIERS[i]!.fromTick).toBeGreaterThan(GRAVITY_TIERS[i - 1]!.fromTick);
      expect(GRAVITY_TIERS[i]!.interval).toBeLessThan(GRAVITY_TIERS[i - 1]!.interval);
    }
    expect(MIN_GRAVITY_INTERVAL).toBe(Math.min(...GRAVITY_TIERS.map((t) => t.interval)));
  });
});

describe("human limits", () => {
  test("at most 20 inputs per second and 5 per second on average", () => {
    expect(game.tickRate / game.minEventGapTicks).toBeLessThanOrEqual(20);
    expect(game.maxEvents / SECONDS).toBeLessThanOrEqual(5);
  });

  test("the replay is refused when inputs come closer than the minimum gap", () => {
    const events: InputEvent[] = [
      { tick: 10, code: CODE_DROP, x: 0, y: 0 },
      { tick: 10 + MIN_EVENT_GAP_TICKS - 1, code: CODE_DROP, x: 0, y: 0 },
    ];
    expect(simulate(game, seedOf("gap"), events, DURATION_TICKS)).toEqual({ ok: false, error: "event-gap" });
  });

  test("the replay is refused above the input budget", () => {
    const events = Array.from({ length: MAX_EVENTS + 1 }, (_, i) => ({ tick: i * MIN_EVENT_GAP_TICKS, code: 0, x: 0, y: 0 }));
    expect(simulate(game, seedOf("budget"), events, DURATION_TICKS)).toEqual({ ok: false, error: "too-many-events" });
  });
});

describe("input size", () => {
  test("the analytic worst case stays under 3 800 bytes", () => {
    const longDeltas = Math.floor((DURATION_TICKS - 1) / (VARINT_ONE_BYTE_MAX + 1));
    const perEvent = 1 + 1 + 3 + 3;
    expect(MAX_EVENTS * perEvent + longDeltas).toBeLessThan(INPUT_BUDGET_BYTES);
  });

  test("the largest valid replay encodes under 3 800 bytes", () => {
    const longGap = VARINT_ONE_BYTE_MAX + 1;
    const spare = DURATION_TICKS - 1 - MAX_EVENTS * MIN_EVENT_GAP_TICKS;
    const longCount = Math.floor(spare / (longGap - MIN_EVENT_GAP_TICKS));
    const events: InputEvent[] = [];
    let tick = 0;
    for (let i = 0; i < MAX_EVENTS; i++) {
      events.push({ tick, code: 255, x: MIN_COORD, y: MIN_COORD });
      tick += i < longCount ? longGap : MIN_EVENT_GAP_TICKS;
    }
    expect(events[events.length - 1]!.tick).toBeLessThan(DURATION_TICKS);
    expect(checkEvents(game, events, DURATION_TICKS)).toBeNull();
    expect(encodeInputs(events).length).toBeLessThan(INPUT_BUDGET_BYTES);
  });

  test("a full budget of honest inputs weighs about 4 bytes each", () => {
    const events = Array.from({ length: MAX_EVENTS }, (_, i) => ({ tick: i * 12, code: CODE_DROP, x: 0, y: 0 }));
    expect(encodeInputs(events).length).toBeLessThanOrEqual(MAX_EVENTS * 4);
  });
});

describe("score bound", () => {
  test("maxScore equals the proven bound", () => {
    const bound = scoreBound();
    expect(LINE_SCORES.every((s, k) => s <= 250 * k)).toBe(true);
    expect(bound.score).toBe(MAX_SCORE);
    expect(MAX_SCORE).toBe(97_500);
  });
});
