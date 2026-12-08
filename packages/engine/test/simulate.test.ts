import { describe, expect, test } from "bun:test";
import { simulate } from "../src/core/simulate";
import { stateHash } from "../src/core/game";
import type { InputEvent } from "../src/core/inputs";
import { probeGame } from "./probe-game";
import { unwrap, unwrapErr } from "./helpers";

const SEED = new Uint8Array(32);
const ev = (tick: number, code = 1, x = 0, y = 0): InputEvent => ({ tick, code, x, y });

describe("simulate runs the game", () => {
  test("runs exactly the requested ticks when the game does not end", () => {
    const def = probeGame(1000);
    const run = unwrap(simulate(def, SEED, [], 50));
    expect(run.ticksRun).toBe(50);
    expect(run.state.tick).toBe(50);
    expect(run.score).toBe(0);
    expect(run.stateHash).toBe(stateHash(def, run.state));
  });

  test("stops on the tick where isOver turns true", () => {
    expect(unwrap(simulate(probeGame(30), SEED, [], 100)).ticksRun).toBe(30);
    expect(unwrap(simulate(probeGame(0), SEED, [], 100)).ticksRun).toBe(0);
  });

  test("runs zero ticks when asked to", () => {
    const run = unwrap(simulate(probeGame(1000), SEED, [], 0));
    expect(run.ticksRun).toBe(0);
    expect(run.state).toEqual({ tick: 0, seen: 0, trace: 0 });
  });

  test("delivers each event on the step of its tick", () => {
    const def = probeGame(1000);
    const run = unwrap(simulate(def, SEED, [ev(3, 2, 5, 7), ev(5, 1, -1, 0)], 10));
    expect(run.state.seen).toBe(2);
    expect(run.state.trace).toBe(14 * 4 + 0 * 6);
    expect(run.score).toBe(2);
  });

  test("allows several events in one tick when the minimal gap is zero", () => {
    const def = probeGame(1000, { minEventGapTicks: 0 });
    const run = unwrap(simulate(def, SEED, [ev(4), ev(4), ev(4)], 10));
    expect(run.state.seen).toBe(3);
  });

  test("accepts events exactly at the minimal gap and leaves the input untouched", () => {
    const events = Object.freeze([ev(1), ev(3), ev(5)]);
    expect(unwrap(simulate(probeGame(1000), SEED, events, 10)).state.seen).toBe(3);
    expect(events).toEqual([ev(1), ev(3), ev(5)]);
  });
});

describe("simulate enforces every limit", () => {
  const def = probeGame(1000);

  test("rejects a tick count above maxTicks or malformed", () => {
    expect(unwrapErr(simulate(def, SEED, [], 101))).toBe("ticks-out-of-range");
    expect(unwrapErr(simulate(def, SEED, [], -1))).toBe("ticks-out-of-range");
    expect(unwrapErr(simulate(def, SEED, [], 1.5))).toBe("ticks-out-of-range");
  });

  test("rejects more events than maxEvents", () => {
    const events = [ev(0), ev(2), ev(4), ev(6), ev(8), ev(10)];
    expect(unwrapErr(simulate(def, SEED, events, 20))).toBe("too-many-events");
  });

  test("rejects invalid codes, coordinates and ticks", () => {
    for (const bad of [ev(0, 256), ev(0, -1), ev(0, 1, 40000), ev(0, 1, 0, -32769), ev(-1), ev(0.5)]) {
      expect(unwrapErr(simulate(def, SEED, [bad], 10))).toBe("invalid-event");
    }
  });

  test("rejects decreasing ticks", () => {
    expect(unwrapErr(simulate(def, SEED, [ev(6), ev(3)], 10))).toBe("ticks-not-monotonic");
  });

  test("rejects events closer than minEventGapTicks", () => {
    expect(unwrapErr(simulate(def, SEED, [ev(4), ev(5)], 10))).toBe("event-gap");
    expect(unwrapErr(simulate(def, SEED, [ev(4), ev(4)], 10))).toBe("event-gap");
  });

  test("rejects events at or after the last tick", () => {
    expect(unwrapErr(simulate(def, SEED, [ev(10)], 10))).toBe("event-after-end");
    expect(unwrapErr(simulate(probeGame(30), SEED, [ev(40)], 100))).toBe("event-after-end");
    expect(unwrapErr(simulate(probeGame(30), SEED, [ev(30)], 100))).toBe("event-after-end");
  });

  test("rejects a seed that is not 32 bytes", () => {
    expect(unwrapErr(simulate(def, new Uint8Array(16), [], 10))).toBe("invalid-seed");
  });

  test("rejects a game that reports a negative or fractional score", () => {
    expect(unwrapErr(simulate(probeGame(5, { score: () => -1 }), SEED, [], 10))).toBe("invalid-score");
    expect(unwrapErr(simulate(probeGame(5, { score: () => 0.5 }), SEED, [], 10))).toBe("invalid-score");
  });
});
