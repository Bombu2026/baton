import { describe, expect, test } from "bun:test";
import { stateHash, type RenderFrame } from "@baton/engine";
import { createHeliRenderer } from "./render";
import {
  FLIGHT_TICKS,
  helicopterMoneyGame as game,
  initHeli,
  PHASE_CRASHED,
  PHASE_FLYING,
  PHASE_TIME_UP,
  READY_TICKS,
  type HeliState,
} from "./rules";
import { CRASH_CEILING, CRASH_FLOOR, CRASH_PARTITION, FP, WALL_COUNT } from "./rules-world";
import { deepFreeze, fakeContext, installCanvasGlobals, seedOf } from "./test-support";
import { framesOf } from "./demo/frames";
import { buildScenario, seedFor } from "./demo/scenarios";

installCanvasGlobals();

const base = initHeli(seedOf("render"));

function flyingAt(flightTicks: number, extra: Partial<HeliState> = {}): HeliState {
  return { ...base, phase: PHASE_FLYING, tick: flightTicks + 12, flightTicks, y: 300 * FP, vy: 512, ...extra };
}

function draw(state: HeliState): string[] {
  const { ctx, calls, texts } = fakeContext();
  createHeliRenderer({ sound: null, haptics: null }).draw(ctx, state, state.tick);
  expect(calls.length).toBeGreaterThan(20);
  return texts();
}

const STATES: Record<string, HeliState> = {
  ready: base,
  readyLate: { ...base, tick: READY_TICKS - 30 },
  lead: flyingAt(30),
  partitionOnScreen: flyingAt(200, { y: base.heights[0]! * FP }),
  justTapped: flyingAt(400, { taps: 9, lastTapTick: 410, vy: -1536 }),
  centeredPass: flyingAt(263, { score: 15, passes: 1, centered: 1, nextWall: 1, lastPassTick: 270, lastPassPoints: 15 }),
  plainPass: flyingAt(263, { score: 10, passes: 1, nextWall: 1, lastPassTick: 272, lastPassPoints: 10 }),
  ceiling: flyingAt(900, { phase: PHASE_CRASHED, crashCause: CRASH_CEILING, y: 70 * FP }),
  floor: flyingAt(900, { phase: PHASE_CRASHED, crashCause: CRASH_FLOOR, y: 585 * FP }),
  partition: flyingAt(1200, { phase: PHASE_CRASHED, crashCause: CRASH_PARTITION, score: 95 }),
  timeUp: flyingAt(FLIGHT_TICKS, { phase: PHASE_TIME_UP, nextWall: WALL_COUNT, score: 720, passes: 48, centered: 48 }),
  lastWalls: flyingAt(5300, { nextWall: WALL_COUNT - 1, score: 690 }),
};

interface Played {
  readonly sounds: string[];
  readonly haptics: string[];
}

// Plays a scripted run through drawFrame, frame by frame, as the host does.
function play(name: Parameters<typeof buildScenario>[0], paintEvery: number): Played {
  const scenario = buildScenario(name, seedFor("day-1"));
  const sounds: string[] = [];
  const haptics: string[] = [];
  const renderer = createHeliRenderer({
    sound: { play: (n) => sounds.push(n) > 0 },
    haptics: { play: (n) => haptics.push(n) > 0 },
    random: () => 0.5,
  });
  const { ctx } = fakeContext(false);
  let i = 0;
  for (const frame of framesOf({ states: scenario.states, events: scenario.events, fps: 60, outroMs: renderer.outroMs })) {
    const frozen = deepFreeze(frame) as RenderFrame<HeliState>;
    const before = stateHash(game, frozen.state);
    if (i++ % paintEvery === 0) renderer.drawFrame?.(ctx, frozen);
    else renderer.update(frozen);
    expect(stateHash(game, frozen.state)).toBe(before);
  }
  return { sounds, haptics };
}

describe("renderer", () => {
  test("draws every kind of state without error", () => {
    for (const state of Object.values(STATES)) expect(() => draw(state)).not.toThrow();
  });

  test("reads the state without writing it", () => {
    for (const state of Object.values(STATES)) {
      const frozen = deepFreeze({ ...state });
      const before = stateHash(game, frozen);
      draw(frozen);
      expect(stateHash(game, frozen)).toBe(before);
    }
  });

  test("shows the score, the passes and the time left", () => {
    const texts = draw(flyingAt(FLIGHT_TICKS - 72 * 60, { score: 135, passes: 11 }));
    expect(texts).toContain("135");
    expect(texts).toContain("11/48");
    expect(texts).toContain("72s");
  });

  test("the clock shows 90 s before the flight", () => {
    expect(draw(STATES.ready!)).toContain("90s");
  });

  test("invites to tap in one line, with no countdown", () => {
    for (const state of [STATES.ready!, STATES.readyLate!]) {
      const texts = draw(state);
      expect(texts).toContain("TAP TO FLY");
      expect(texts.some((t) => /auto|start in/i.test(t))).toBe(false);
    }
    expect(draw(STATES.lead!)).not.toContain("TAP TO FLY");
  });

  test("pops +15 CENTERED or +10 after a passage", () => {
    const centered = draw(STATES.centeredPass!);
    expect(centered).toContain("+15");
    expect(centered).toContain("CENTERED");
    expect(draw(STATES.plainPass!)).toContain("+10");
  });

  test("the end screen names the cause and the final score", () => {
    expect(draw(STATES.ceiling!)).toContain("HIT THE CEILING");
    expect(draw(STATES.floor!)).toContain("HIT THE FLOOR");
    const partition = draw(STATES.partition!);
    expect(partition).toContain("HIT A PARTITION");
    expect(partition).toContain("95");
    const timeUp = draw(STATES.timeUp!);
    expect(timeUp).toContain("TIME UP");
    expect(timeUp).toContain("720");
    expect(timeUp).toContain("48/48");
    expect(timeUp).toContain("PERFECT");
  });

  test("keeps painting the outro once the run is over", () => {
    expect(createHeliRenderer({ sound: null, haptics: null }).outroMs).toBeGreaterThan(2000);
  });
});

describe("feedback through a whole run", () => {
  test("a perfect flight taps, collects, scores, then celebrates", () => {
    const { sounds, haptics } = play("perfect", 25);
    expect(sounds.filter((s) => s === "tap").length).toBeGreaterThan(100);
    expect(sounds.filter((s) => s === "combo").length).toBe(WALL_COUNT);
    expect(sounds.filter((s) => s === "great").length).toBe(WALL_COUNT);
    expect(sounds).toContain("start");
    expect(sounds).toContain("victory");
    expect(sounds.filter((s) => s === "countdown").length).toBe(3);
    expect(haptics).toContain("victory");
  });

  test("a crash hits, then plays the end, and counts the score up", () => {
    const { sounds, haptics } = play("partition", 7);
    expect(sounds).toContain("hit");
    expect(sounds.indexOf("end")).toBeGreaterThan(sounds.indexOf("hit"));
    expect(sounds.lastIndexOf("tick")).toBeGreaterThan(sounds.indexOf("end"));
    expect(haptics).toContain("hit");
    expect(haptics).toContain("gameover");
  });

  test("an off-centre passage drops its coins and scores +10", () => {
    const { sounds } = play("noisy", 40);
    expect(sounds).toContain("good");
  });
});
