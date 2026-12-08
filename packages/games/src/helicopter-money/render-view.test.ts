import { describe, expect, test } from "bun:test";
import { initHeli, PHASE_CRASHED, PHASE_FLYING, PHASE_READY, PHASE_TIME_UP, READY_TICKS, stepHeli, TAP, type HeliState } from "./rules";
import { CRASH_FLOOR, CRASH_PARTITION, FLOOR_Y, FP, WALL_COUNT } from "./rules-world";
import { detectHeli } from "./render-events";
import { boostWeight, favoredAngle, tapStretch } from "./render-ceo";
import { crashCeo, thrownBaton } from "./render-outro";
import { contactOf, ticksToCrash, viewOf, wallsInView } from "./render-view";
import { seedOf } from "./test-support";
import { buildScenario, seedFor } from "./demo/scenarios";

const base = initHeli(seedOf("view"));
const tap = { tick: 0, code: TAP, x: 0, y: 0 };

function flying(extra: Partial<HeliState> = {}): HeliState {
  return { ...base, phase: PHASE_FLYING, tick: 200, flightTicks: 100, y: 320 * FP, vy: 0, ...extra };
}

describe("interpolated view", () => {
  test("lands halfway between two ticks at alpha 0.5", () => {
    const a = flying({ y: 300 * FP });
    const b = { ...a, tick: 201, flightTicks: 101, y: 310 * FP };
    const v = viewOf(a, b, 0.5);
    expect(v.y).toBeCloseTo(305, 5);
    expect(v.flight).toBeCloseTo(100.5, 5);
    expect(v.scroll).toBeCloseTo(100.5 * 2 + 100 * 0.5, 5);
  });

  test("drifts the decor slowly while the CEO hovers, then flies at the rules' speed", () => {
    const waiting = { ...base, tick: 60 };
    expect(viewOf(waiting, waiting, 0).scroll).toBe(30);
    const flown = flying({ tick: 160, flightTicks: 100 });
    const later = { ...flown, tick: 161, flightTicks: 101 };
    expect(viewOf(later, later, 0).scroll - viewOf(flown, flown, 0).scroll).toBe(2);
  });

  test("starts the sputter in the last second of the wait only", () => {
    expect(viewOf(base, base, 0).sputter).toBe(0);
    const late = { ...base, tick: READY_TICKS - 1 };
    expect(viewOf(late, late, 0).sputter).toBeGreaterThan(0.9);
  });

  test("counts tap and pass ages from the tick that took them", () => {
    const s = flying({ lastTapTick: 199, lastPassTick: 190 });
    const v = viewOf(s, s, 0);
    expect(v.tapAge).toBe(1);
    expect(v.passAge).toBe(10);
    expect(viewOf(base, base, 0).tapAge).toBe(Number.POSITIVE_INFINITY);
  });

  test("lists the partitions on screen, the next one with its coins", () => {
    const s = flying({ flightTicks: 200, nextWall: 0 });
    const walls = wallsInView(s, 200, 360);
    expect(walls.length).toBeGreaterThan(0);
    expect(walls[0]!.index).toBe(0);
    expect(walls[0]!.coins).toBe(true);
    const sampled = wallsInView({ ...s, centerMark: 1 }, 200, 360);
    expect(sampled[0]!.coins).toBe(false);
  });
});

describe("danger and contact", () => {
  test("sees a crash coming when the CEO stops tapping near the floor", () => {
    expect(ticksToCrash(flying({ y: (FLOOR_Y - 30) * FP, vy: 2000 }), 9)).not.toBeNull();
    expect(ticksToCrash(flying({ y: 320 * FP, vy: -1536 }), 9)).toBeNull();
    expect(ticksToCrash(base, 9)).toBeNull();
  });

  test("puts the contact of a crash on the obstacle", () => {
    const floor = { ...flying({ y: 580 * FP }), phase: PHASE_CRASHED, crashCause: CRASH_FLOOR } as HeliState;
    expect(contactOf(floor, floor)).toMatchObject({ cause: CRASH_FLOOR, y: FLOOR_Y, side: 1 });
    const scenario = buildScenario("partition", seedFor("day-1"));
    const st = scenario.states;
    const end = st[st.length - 1]!;
    expect(end.crashCause).toBe(CRASH_PARTITION);
    const contact = contactOf(st[st.length - 2]!, end);
    expect(contact.cause).toBe(CRASH_PARTITION);
    expect(Math.abs(contact.y - end.y / FP)).toBeLessThan(40);
  });
});

describe("events between two ticks", () => {
  test("a tap in the ready phase launches the flight", () => {
    const next = stepHeli(base, [tap]);
    const events = detectHeli(base, next);
    expect(events).toContainEqual(expect.objectContaining({ kind: "tap", first: true }));
  });

  test("the flight starting by itself is its own moment", () => {
    const waiting = { ...base, tick: READY_TICKS - 1 };
    const next = stepHeli(waiting, []);
    expect(next.phase).toBe(PHASE_FLYING);
    expect(detectHeli(waiting, next).map((e) => e.kind)).toEqual(["autostart"]);
  });

  test("a whole run gives one sample and one pass per partition, then the end", () => {
    const { states } = buildScenario("perfect", seedFor("day-1"));
    const kinds = states.slice(1).flatMap((s, i) => detectHeli(states[i]!, s).map((e) => e.kind));
    expect(kinds.filter((k) => k === "sample").length).toBe(WALL_COUNT);
    expect(kinds.filter((k) => k === "pass").length).toBe(WALL_COUNT);
    expect(kinds.filter((k) => k === "second").length).toBe(10);
    expect(kinds[kinds.length - 1]).toBe("timeup");
    expect(states[states.length - 1]!.phase).toBe(PHASE_TIME_UP);
    expect(kinds).not.toContain("crash");
  });

  test("a crash is reported once", () => {
    const { states } = buildScenario("partition", seedFor("day-1"));
    const crashes = states.slice(1).flatMap((s, i) => detectHeli(states[i]!, s)).filter((e) => e.kind === "crash");
    expect(crashes.length).toBe(1);
  });

  test("nothing happens while the CEO just hovers", () => {
    const next = stepHeli(base, []);
    expect(next.phase).toBe(PHASE_READY);
    expect(detectHeli(base, next)).toEqual([]);
  });
});

describe("the CEO's motion", () => {
  test("a tap squashes him for a frame, then stretches him, then settles", () => {
    expect(tapStretch(0)).toBeLessThan(0);
    expect(Math.max(...[2, 3, 4, 5, 6].map(tapStretch))).toBeGreaterThan(0.08);
    expect(Math.abs(tapStretch(39))).toBeLessThan(0.02);
    expect(tapStretch(Number.POSITIVE_INFINITY)).toBe(0);
  });

  test("the boost pose comes in fast and fades within a third of a second", () => {
    expect(boostWeight(0)).toBe(0);
    expect(boostWeight(4)).toBe(1);
    expect(boostWeight(23)).toBe(0);
  });

  test("the rotor never turns backwards, and lingers side-on", () => {
    for (let a = 0; a < 7; a += 0.05) expect(favoredAngle(a + 0.05)).toBeGreaterThan(favoredAngle(a));
    const sideOn = favoredAngle(0.1) - favoredAngle(0);
    const endOn = favoredAngle(Math.PI / 2 + 0.05) - favoredAngle(Math.PI / 2 - 0.05);
    expect(sideOn).toBeLessThan(endOn);
  });

  test("after a crash he lands on the duct floor, dizzy, and the baton lies beside him", () => {
    const contact = { cause: CRASH_PARTITION, x: 120, y: 400, side: 1, frontal: true } as const;
    const rest = crashCeo(contact, 380, 3000, 3);
    expect(rest.y).toBeCloseTo(1662, 0);
    expect(rest.dizzy).toBe(true);
    expect(rest.x).toBeLessThan(300);
    expect(crashCeo(contact, 380, 50, 0).impact).toBeLessThan(1);
    const baton = thrownBaton(contact, 380, 3000, 0);
    expect(baton.lying).toBe(true);
    expect(thrownBaton(contact, 380, 300, 0).lying).toBe(false);
  });
});
