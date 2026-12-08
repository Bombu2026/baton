import { describe, expect, test } from "bun:test";
import {
  AIM_MAX,
  axisAt,
  classifyOffset,
  CLEAN_HALF,
  descendingCrossing,
  FP,
  GRAVITY,
  isqrt,
  LAUNCH_X,
  LAUNCH_Y,
  launchFor,
  MAX_FLIGHT_TICKS,
  NO_CROSSING,
  OFFSCREEN_Y,
  OUTCOME_CLEAN,
  OUTCOME_MISS,
  OUTCOME_RIM,
  POWER_MAX,
  resolveShot,
  RIM_HALF,
  VX_GAIN,
  VY_BASE,
  VY_GAIN,
  WIND_UNIT,
} from "../rules-physics";
import { draws } from "./helpers";

function stepAxis(p0: number, v0: number, a: number, n: number): number {
  let p = p0;
  let v = v0;
  for (let i = 0; i < n; i++) {
    v += a;
    p += v;
  }
  return p;
}

function bruteCrossing(p0: number, v0: number, a: number, plane: number, limit: number): number {
  let p = p0;
  let v = v0;
  let above = p0 < plane;
  for (let n = 1; n <= limit; n++) {
    v += a;
    p += v;
    if (p < plane) above = true;
    else if (above) return n;
  }
  return NO_CROSSING;
}

const TOP = 300 * FP;

describe("launch quantisation", () => {
  test("maps the gesture to integer velocities and the wind to an acceleration", () => {
    expect(launchFor(40, 200, 1)).toEqual({ aim: 40, power: 200, vx: 40 * VX_GAIN, vy: -(VY_BASE + 200 * VY_GAIN), ax: WIND_UNIT });
    expect(launchFor(-7, 0, -3)).toEqual({ aim: -7, power: 0, vx: -7 * VX_GAIN, vy: -VY_BASE, ax: -3 * WIND_UNIT });
  });

  test("clamps aim and power to the human range", () => {
    expect(launchFor(32767, 32767, 0)).toEqual(launchFor(AIM_MAX, POWER_MAX, 0));
    expect(launchFor(-32768, -32768, 0)).toEqual(launchFor(-AIM_MAX, 0, 0));
    expect(launchFor(AIM_MAX + 1, POWER_MAX + 1, 2)).toEqual(launchFor(AIM_MAX, POWER_MAX, 2));
  });
});

describe("integer trajectory", () => {
  test("gives frozen positions for a reference throw", () => {
    const launch = launchFor(40, 200, 1);
    expect(axisAt(LAUNCH_X, launch.vx, launch.ax, 0)).toBe(46080);
    expect(axisAt(LAUNCH_X, launch.vx, launch.ax, 10)).toBe(48590);
    expect(axisAt(LAUNCH_Y, launch.vy, GRAVITY, 10)).toBe(112160);
    expect(axisAt(LAUNCH_X, launch.vx, launch.ax, 60)).toBe(64140);
    expect(axisAt(LAUNCH_Y, launch.vy, GRAVITY, 60)).toBe(74560);
  });

  test("the closed form equals tick-by-tick integration on 3 000 random throws", () => {
    const d = draws("axis");
    for (let i = 0; i < 3000; i++) {
      const launch = launchFor(d.between(-AIM_MAX, AIM_MAX), d.between(0, POWER_MAX), d.between(-3, 3));
      const n = d.between(0, MAX_FLIGHT_TICKS);
      expect(axisAt(LAUNCH_X, launch.vx, launch.ax, n)).toBe(stepAxis(LAUNCH_X, launch.vx, launch.ax, n));
      expect(axisAt(LAUNCH_Y, launch.vy, GRAVITY, n)).toBe(stepAxis(LAUNCH_Y, launch.vy, GRAVITY, n));
    }
  });

  test("stays inside 32-bit integers for every reachable value", () => {
    for (const n of [0, 1, MAX_FLIGHT_TICKS]) {
      for (const launch of [launchFor(AIM_MAX, POWER_MAX, 3), launchFor(-AIM_MAX, POWER_MAX, -3), launchFor(0, 0, 0)]) {
        const x = axisAt(LAUNCH_X, launch.vx, launch.ax, n);
        const y = axisAt(LAUNCH_Y, launch.vy, GRAVITY, n);
        expect(x | 0).toBe(x);
        expect(y | 0).toBe(y);
      }
    }
  });
});

describe("integer square root", () => {
  test("returns the floor of the root on edges and 5 000 random values", () => {
    expect([0, 1, 2, 3, 4, 15, 16, 17, 99, 100].map(isqrt)).toEqual([0, 1, 1, 1, 2, 3, 4, 4, 9, 10]);
    expect(isqrt(0x7fffffff)).toBe(46340);
    const d = draws("isqrt");
    for (let i = 0; i < 5000; i++) {
      const n = d.next(0x7fffffff);
      const r = isqrt(n);
      expect(r * r <= n && (r + 1) * (r + 1) > n).toBe(true);
    }
  });
});

describe("plane crossing in closed form", () => {
  test("finds the reference crossing on the way down", () => {
    const launch = launchFor(40, 200, 1);
    expect(descendingCrossing(LAUNCH_Y, launch.vy, GRAVITY, TOP)).toBe(62);
    expect(axisAt(LAUNCH_Y, launch.vy, GRAVITY, 61)).toBeLessThan(TOP);
    expect(axisAt(LAUNCH_Y, launch.vy, GRAVITY, 62)).toBeGreaterThanOrEqual(TOP);
  });

  test("reports no crossing when the apex stays under the plane", () => {
    expect(descendingCrossing(LAUNCH_Y, -VY_BASE, GRAVITY, 100 * FP)).toBe(NO_CROSSING);
  });

  test("counts a tick that lands exactly on the plane as the crossing", () => {
    const exact = axisAt(LAUNCH_Y, -4160, GRAVITY, 62);
    expect(descendingCrossing(LAUNCH_Y, -4160, GRAVITY, exact)).toBe(62);
    expect(descendingCrossing(LAUNCH_Y, -4160, GRAVITY, exact + 1)).toBe(63);
  });

  test("ignores an apex that touches the plane without going above it", () => {
    const apex = axisAt(LAUNCH_Y, -VY_BASE, GRAVITY, 26);
    expect(Math.min(axisAt(LAUNCH_Y, -VY_BASE, GRAVITY, 25), axisAt(LAUNCH_Y, -VY_BASE, GRAVITY, 27))).toBeGreaterThanOrEqual(apex);
    expect(descendingCrossing(LAUNCH_Y, -VY_BASE, GRAVITY, apex)).toBe(NO_CROSSING);
    expect(descendingCrossing(LAUNCH_Y, -VY_BASE, GRAVITY, apex + 1)).toBe(27);
  });

  test("matches tick-by-tick search on 4 000 random planes and launches", () => {
    const d = draws("crossing");
    for (let i = 0; i < 4000; i++) {
      const v0 = -d.between(VY_BASE, VY_BASE + POWER_MAX * VY_GAIN);
      const plane = d.between(20 * FP, OFFSCREEN_Y);
      expect(descendingCrossing(LAUNCH_Y, v0, GRAVITY, plane)).toBe(bruteCrossing(LAUNCH_Y, v0, GRAVITY, plane, 400));
    }
  });
});

describe("box outcome at the unit", () => {
  test("classifies the crossing offset at each boundary", () => {
    expect(classifyOffset(0)).toBe(OUTCOME_CLEAN);
    expect(classifyOffset(CLEAN_HALF)).toBe(OUTCOME_CLEAN);
    expect(classifyOffset(-CLEAN_HALF)).toBe(OUTCOME_CLEAN);
    expect(classifyOffset(CLEAN_HALF + 1)).toBe(OUTCOME_RIM);
    expect(classifyOffset(-CLEAN_HALF - 1)).toBe(OUTCOME_RIM);
    expect(classifyOffset(RIM_HALF)).toBe(OUTCOME_RIM);
    expect(classifyOffset(-RIM_HALF)).toBe(OUTCOME_RIM);
    expect(classifyOffset(RIM_HALF + 1)).toBe(OUTCOME_MISS);
    expect(classifyOffset(-RIM_HALF - 1)).toBe(OUTCOME_MISS);
  });

  const hitX = 46080 + 240 * 62 + (2 * 62 * 63) / 2;

  test("a centred throw is clean and stops at the crossing tick", () => {
    expect(hitX).toBe(64866);
    const shot = resolveShot({ boxX: hitX, boxTop: TOP, wind: 1 }, 40, 200);
    expect(shot).toEqual({ aim: 40, power: 200, outcome: OUTCOME_CLEAN, offset: 0, crossTick: 62, flightTicks: 62 });
  });

  test("the clean edge, the rim and the miss are one sub-pixel apart", () => {
    const at = (boxX: number) => resolveShot({ boxX, boxTop: TOP, wind: 1 }, 40, 200);
    expect(at(hitX - CLEAN_HALF).outcome).toBe(OUTCOME_CLEAN);
    expect(at(hitX - CLEAN_HALF - 1).outcome).toBe(OUTCOME_RIM);
    expect(at(hitX + RIM_HALF).outcome).toBe(OUTCOME_RIM);
    expect(at(hitX + RIM_HALF + 1).outcome).toBe(OUTCOME_MISS);
    expect(at(hitX + RIM_HALF + 1).offset).toBe(-RIM_HALF - 1);
  });

  test("a miss keeps flying until it leaves the screen", () => {
    const shot = resolveShot({ boxX: 20 * FP, boxTop: TOP, wind: 1 }, 40, 200);
    expect(shot.outcome).toBe(OUTCOME_MISS);
    expect(shot.flightTicks).toBe(descendingCrossing(LAUNCH_Y, -4160, GRAVITY, OFFSCREEN_Y));
    expect(shot.flightTicks).toBeGreaterThan(62);
  });

  test("a throw that never reaches the opening is a miss", () => {
    const shot = resolveShot({ boxX: LAUNCH_X, boxTop: 100 * FP, wind: 0 }, 0, 0);
    expect(shot.outcome).toBe(OUTCOME_MISS);
    expect(shot.crossTick).toBe(NO_CROSSING);
  });

  test("no flight lasts longer than MAX_FLIGHT_TICKS, and the strongest throw needs all of it", () => {
    const strongest = descendingCrossing(LAUNCH_Y, -(VY_BASE + POWER_MAX * VY_GAIN), GRAVITY, OFFSCREEN_Y);
    expect(strongest).toBe(MAX_FLIGHT_TICKS);
    for (let power = 0; power <= POWER_MAX; power++) {
      expect(resolveShot({ boxX: 0, boxTop: TOP, wind: 3 }, AIM_MAX, power).flightTicks).toBeLessThanOrEqual(MAX_FLIGHT_TICKS);
    }
  });
});
