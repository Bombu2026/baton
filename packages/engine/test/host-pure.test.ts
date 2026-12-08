import { describe, expect, test } from "bun:test";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, MAX_STEPS_PER_FRAME } from "../src/host/constants";
import { stepsDue } from "../src/host/clock";
import { fitViewport, toLogicalPoint } from "../src/host/viewport";
import { EMPTY_GATE, gateInput, type GateLimits } from "../src/host/input-gate";

describe("stepsDue", () => {
  const dt = 1000 / 60;

  test("returns no step before a full tick has elapsed", () => {
    expect(stepsDue(0, 60)).toEqual({ steps: 0, remainderMs: 0 });
    expect(stepsDue(dt - 0.01, 60).steps).toBe(0);
    expect(stepsDue(dt - 0.01, 60).remainderMs).toBeCloseTo(dt - 0.01, 9);
  });

  test("returns whole steps and keeps the remainder", () => {
    const due = stepsDue(2 * dt + 3, 60);
    expect(due.steps).toBe(2);
    expect(due.remainderMs).toBeCloseTo(3, 9);
    expect(stepsDue(5 * dt + 0.5, 60).steps).toBe(5);
  });

  test("caps a long frame at five steps and drops the backlog", () => {
    expect(MAX_STEPS_PER_FRAME).toBe(5);
    expect(stepsDue(6 * dt + 1, 60)).toEqual({ steps: 5, remainderMs: 0 });
    expect(stepsDue(60_000, 60)).toEqual({ steps: 5, remainderMs: 0 });
  });

  test("treats negative or non-finite time as zero", () => {
    expect(stepsDue(-5, 60)).toEqual({ steps: 0, remainderMs: 0 });
    expect(stepsDue(Number.NaN, 60)).toEqual({ steps: 0, remainderMs: 0 });
    expect(stepsDue(Number.POSITIVE_INFINITY, 60)).toEqual({ steps: 0, remainderMs: 0 });
  });

  test("refuses an invalid tick rate", () => {
    expect(() => stepsDue(10, 0)).toThrow(RangeError);
    expect(() => stepsDue(10, -60)).toThrow(RangeError);
    expect(() => stepsDue(10, Number.NaN)).toThrow(RangeError);
  });
});

describe("viewport", () => {
  test("uses a 360 x 640 portrait logical space", () => {
    expect([LOGICAL_WIDTH, LOGICAL_HEIGHT]).toEqual([360, 640]);
  });

  test("letterboxes a wide container horizontally", () => {
    const vp = fitViewport(1000, 640, 1);
    expect(vp.scale).toBe(1);
    expect(vp.offsetX).toBe(320);
    expect(vp.offsetY).toBe(0);
    expect([vp.pixelWidth, vp.pixelHeight]).toEqual([1000, 640]);
  });

  test("letterboxes a tall container vertically and applies the pixel ratio", () => {
    const vp = fitViewport(180, 400, 3);
    expect(vp.scale).toBe(0.5);
    expect(vp.offsetX).toBe(0);
    expect(vp.offsetY).toBe(40);
    expect([vp.pixelWidth, vp.pixelHeight]).toEqual([540, 1200]);
  });

  test("falls back to a pixel ratio of 1 and survives an empty container", () => {
    expect(fitViewport(360, 640, Number.NaN).pixelWidth).toBe(360);
    expect(fitViewport(360, 640, 0).pixelWidth).toBe(360);
    const empty = fitViewport(0, 0, 2);
    expect(empty.scale).toBe(0);
    expect([empty.pixelWidth, empty.pixelHeight]).toEqual([0, 0]);
  });

  test("maps client coordinates back to logical coordinates", () => {
    const vp = fitViewport(180, 400, 2);
    const rect = { left: 10, top: 20 };
    expect(toLogicalPoint(rect, vp, 10, 60)).toEqual({ x: 0, y: 0 });
    expect(toLogicalPoint(rect, vp, 10 + 90, 60 + 160)).toEqual({ x: 180, y: 320 });
  });
});

describe("input gate", () => {
  const limits: GateLimits = { minEventGapTicks: 6, maxEvents: 3, maxTicks: 100 };

  test("records a valid input at the given tick, rounding coordinates", () => {
    const gate = gateInput(EMPTY_GATE, limits, 4, 1, 10.4, -2.6);
    expect(gate.events).toEqual([{ tick: 4, code: 1, x: 10, y: -3 }]);
    expect(EMPTY_GATE.events).toEqual([]);
  });

  test("normalises negative zero and clamps to 16 bits", () => {
    const gate = gateInput(EMPTY_GATE, limits, 0, 1, -0.4, 1e9);
    const event = gate.events[0]!;
    expect(Object.is(event.x, -0)).toBe(false);
    expect(event.x).toBe(0);
    expect(event.y).toBe(32767);
    expect(gateInput(EMPTY_GATE, limits, 0, 1, -1e9, 0).events[0]!.x).toBe(-32768);
  });

  test("drops inputs closer than the minimal gap, then accepts at the gap", () => {
    const first = gateInput(EMPTY_GATE, limits, 10, 1, 0, 0);
    expect(gateInput(first, limits, 15, 1, 0, 0)).toBe(first);
    expect(gateInput(first, limits, 10, 1, 0, 0)).toBe(first);
    expect(gateInput(first, limits, 16, 1, 0, 0).events.length).toBe(2);
  });

  test("drops inputs past maxEvents or maxTicks", () => {
    let gate = EMPTY_GATE;
    for (const tick of [0, 10, 20, 30]) gate = gateInput(gate, limits, tick, 1, 0, 0);
    expect(gate.events.length).toBe(3);
    expect(gateInput(EMPTY_GATE, limits, 100, 1, 0, 0)).toBe(EMPTY_GATE);
  });

  test("drops invalid codes and non-finite coordinates", () => {
    for (const [code, x, y] of [[256, 0, 0], [-1, 0, 0], [1.5, 0, 0], [1, Number.NaN, 0], [1, 0, Number.POSITIVE_INFINITY]] as const) {
      expect(gateInput(EMPTY_GATE, limits, 0, code, x, y)).toBe(EMPTY_GATE);
    }
  });
});
