import { describe, expect, test } from "bun:test";
import { clamp, clamp01, damp, ease, invLerp, lerp, lerpAngle, remap, wrapAngle, type EaseName } from "../src/host/juice/ease";
import { isSpringAtRest, SPRING, squashStretch, stepSpring, velocityStretch, type SpringConfig, type SpringState } from "../src/host/juice/spring";
import { createTweens } from "../src/host/juice/tween";

const NAMES = Object.keys(ease) as EaseName[];
const samples = (fn: (t: number) => number): number[] => Array.from({ length: 101 }, (_, i) => fn(i / 100));

describe("easing", () => {
  test("every easing starts at 0 and ends at 1", () => {
    expect(NAMES.length).toBeGreaterThanOrEqual(22);
    for (const name of NAMES) {
      expect(ease[name](0)).toBeCloseTo(0, 6);
      expect(ease[name](1)).toBeCloseTo(1, 6);
    }
  });

  test("clamps progress outside [0, 1] and treats NaN as the start", () => {
    for (const name of NAMES) {
      expect(ease[name](-3)).toBeCloseTo(0, 6);
      expect(ease[name](7)).toBeCloseTo(1, 6);
      expect(ease[name](Number.NaN)).toBeCloseTo(0, 6);
    }
  });

  test("monotonic easings never go backwards", () => {
    const monotonic: EaseName[] = [
      "linear", "inQuad", "outQuad", "inOutQuad", "inCubic", "outCubic", "inOutCubic", "inQuart", "outQuart",
      "inOutQuart", "inSine", "outSine", "inOutSine", "inExpo", "outExpo", "inOutExpo", "inCirc", "outCirc",
    ];
    for (const name of monotonic) {
      const values = samples(ease[name]);
      for (let i = 1; i < values.length; i++) expect(values[i]!).toBeGreaterThanOrEqual(values[i - 1]! - 1e-12);
    }
  });

  test("back and elastic curves overshoot, bounce touches the end early", () => {
    expect(Math.max(...samples(ease.outBack))).toBeGreaterThan(1.05);
    expect(Math.min(...samples(ease.inBack))).toBeLessThan(-0.05);
    expect(Math.max(...samples(ease.outElastic))).toBeGreaterThan(1.05);
    expect(ease.outBounce(1 / 2.75)).toBeCloseTo(1, 6);
    expect(ease.outBounce(0.5)).toBeLessThan(1);
  });

  test("in and out curves mirror each other, in-out curves are symmetric", () => {
    const families = ["Quad", "Cubic", "Quart", "Sine", "Expo", "Circ", "Back"] as const;
    for (const family of families) {
      const inFn = ease[`in${family}`];
      const outFn = ease[`out${family}`];
      const inOutFn = ease[`inOut${family}`];
      for (const t of [0.1, 0.25, 0.5, 0.8]) {
        expect(outFn(t)).toBeCloseTo(1 - inFn(1 - t), 9);
        expect(inOutFn(t) + inOutFn(1 - t)).toBeCloseTo(1, 9);
      }
    }
  });
});

describe("interpolation helpers", () => {
  test("lerp, clamp, invLerp and remap", () => {
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(lerp(0, 10, 2)).toBe(20);
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp01(0.4)).toBe(0.4);
    expect(clamp01(Number.NaN)).toBe(0);
    expect(invLerp(10, 20, 15)).toBe(0.5);
    expect(invLerp(5, 5, 7)).toBe(0);
    expect(remap(5, 0, 10, 100, 200)).toBe(150);
    expect(remap(20, 0, 10, 100, 200)).toBe(300);
    expect(remap(20, 0, 10, 100, 200, true)).toBe(200);
  });

  test("wraps angles into (-pi, pi]", () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(-Math.PI / 2 - 4 * Math.PI)).toBeCloseTo(-Math.PI / 2, 9);
    expect(wrapAngle(0.5)).toBe(0.5);
  });

  test("interpolates angles along the short way round", () => {
    const deg = Math.PI / 180;
    const mid = lerpAngle(350 * deg, 10 * deg, 0.5);
    expect(Math.cos(mid)).toBeCloseTo(1, 9);
    expect(Math.sin(mid)).toBeCloseTo(0, 9);
    expect(lerpAngle(0, Math.PI / 2, 0.5)).toBeCloseTo(Math.PI / 4, 9);
    const back = lerpAngle(10 * deg, 350 * deg, 0.25);
    expect(back).toBeCloseTo(5 * deg, 9);
  });

  test("damp is frame-rate independent and converges", () => {
    expect(damp(0, 10, 5, 0)).toBe(0);
    expect(damp(0, 10, 5, 1e9)).toBeCloseTo(10, 9);
    const once = damp(0, 10, 8, 100);
    const twice = damp(damp(0, 10, 8, 50), 10, 8, 50);
    expect(twice).toBeCloseTo(once, 9);
    expect(damp(3, 10, 8, Number.NaN)).toBe(3);
  });
});

function run(config: SpringConfig, frameMs: number, durationMs: number, target = 1): { final: SpringState; max: number; at250: number } {
  let s: SpringState = { value: 0, velocity: 0 };
  let max = 0;
  let at250 = Number.NaN;
  for (let t = 0; t < durationMs; t += frameMs) {
    s = stepSpring(s, target, config, frameMs);
    max = Math.max(max, s.value);
    if (Number.isNaN(at250) && t + frameMs >= 250) at250 = s.value;
  }
  return { final: s, max, at250 };
}

describe("damped spring", () => {
  test("settles on its target", () => {
    const { final } = run(SPRING.snappy, 1000 / 60, 2000);
    expect(final.value).toBeCloseTo(1, 3);
    expect(isSpringAtRest(final, 1)).toBe(true);
    expect(isSpringAtRest({ value: 0.5, velocity: 0 }, 1)).toBe(false);
  });

  test("an under-damped spring overshoots, a critically damped one does not", () => {
    expect(run(SPRING.bouncy, 1000 / 60, 2000).max).toBeGreaterThan(1.05);
    expect(run({ frequency: 3, damping: 1 }, 1000 / 60, 2000).max).toBeLessThanOrEqual(1 + 1e-6);
  });

  test("an over-damped spring crawls in without overshoot", () => {
    const { final, max } = run({ frequency: 2, damping: 2.5 }, 1000 / 60, 6000);
    expect(max).toBeLessThanOrEqual(1);
    expect(final.value).toBeCloseTo(1, 3);
  });

  test("gives nearly the same motion at 60 and 144 frames per second", () => {
    const a = run(SPRING.bouncy, 1000 / 60, 300).at250;
    const b = run(SPRING.bouncy, 1000 / 144, 300).at250;
    expect(Math.abs(a - b)).toBeLessThan(0.05);
  });

  test("stays finite on a huge, negative or invalid step and never mutates its input", () => {
    const start = Object.freeze({ value: 0, velocity: 0 });
    const huge = stepSpring(start, 1, SPRING.wobbly, 5000);
    expect(Number.isFinite(huge.value) && Math.abs(huge.value) < 10).toBe(true);
    expect(stepSpring(start, 1, SPRING.bouncy, -16)).toBe(start);
    expect(stepSpring(start, 1, SPRING.bouncy, Number.NaN)).toBe(start);
    expect(start).toEqual({ value: 0, velocity: 0 });
  });
});

describe("squash and stretch", () => {
  test("keeps the area constant", () => {
    const tall = squashStretch(0.5);
    expect(tall.sy).toBe(1.5);
    expect(tall.sx * tall.sy).toBeCloseTo(1, 9);
    const flat = squashStretch(-0.3);
    expect(flat.sy).toBeCloseTo(0.7, 9);
    expect(flat.sx * flat.sy).toBeCloseTo(1, 9);
    expect(squashStretch(-5).sy).toBeGreaterThan(0);
    expect(squashStretch(Number.NaN)).toEqual({ sx: 1, sy: 1 });
  });

  test("stretches along the velocity, capped", () => {
    const right = velocityStretch(100, 0, 0.002, 0.5);
    expect(right.angle).toBeCloseTo(0, 9);
    expect(right.sx).toBeCloseTo(1.2, 9);
    expect(right.sx * right.sy).toBeCloseTo(1, 9);
    const fall = velocityStretch(0, -1000, 0.002, 0.5);
    expect(fall.angle).toBeCloseTo(-Math.PI / 2, 9);
    expect(fall.sx).toBeCloseTo(1.5, 9);
    expect(velocityStretch(0, 0, 0.002, 0.5)).toEqual({ angle: 0, sx: 1, sy: 1 });
  });
});

describe("tween scheduler", () => {
  test("reports eased values on the display clock and completes once", () => {
    const tweens = createTweens();
    const seen: number[] = [];
    let done = 0;
    tweens.add({ from: 0, to: 100, durationMs: 200, ease: ease.linear, onUpdate: (v) => seen.push(v), onComplete: () => done++ });
    tweens.update(0);
    tweens.update(100);
    tweens.update(200);
    tweens.update(300);
    expect(seen).toEqual([0, 50, 100]);
    expect(done).toBe(1);
    expect(tweens.active).toBe(0);
  });

  test("waits for its delay and uses an ease-out curve by default", () => {
    const tweens = createTweens();
    const seen: number[] = [];
    tweens.add({ from: 0, to: 1, durationMs: 200, delayMs: 100, onUpdate: (v) => seen.push(v) });
    tweens.update(50);
    expect(seen).toEqual([]);
    tweens.update(200);
    expect(seen[0]).toBeGreaterThan(0.5);
  });

  test("cancels a tween before it completes", () => {
    const tweens = createTweens();
    const seen: number[] = [];
    const id = tweens.add({ from: 0, to: 1, durationMs: 100, onUpdate: (v) => seen.push(v) });
    expect(tweens.cancel(id)).toBe(true);
    expect(tweens.cancel(id)).toBe(false);
    tweens.update(50);
    expect(seen).toEqual([]);
  });

  test("chains a tween started from onComplete at the completion time", () => {
    const tweens = createTweens();
    const seen: number[] = [];
    tweens.add({
      from: 0,
      to: 100,
      durationMs: 200,
      ease: ease.linear,
      onUpdate: () => {},
      onComplete: () => {
        tweens.add({ from: 100, to: 0, durationMs: 100, ease: ease.linear, onUpdate: (v) => seen.push(v) });
      },
    });
    tweens.update(200);
    tweens.update(250);
    expect(seen).toEqual([50]);
  });

  test("ignores a clock that goes backwards and jumps a zero-length tween to its end", () => {
    const tweens = createTweens(1000);
    const seen: number[] = [];
    tweens.add({ from: 0, to: 10, durationMs: 100, ease: ease.linear, onUpdate: (v) => seen.push(v) });
    tweens.update(1050);
    tweens.update(900);
    expect(seen).toEqual([5, 5]);
    const jump: number[] = [];
    tweens.add({ from: 3, to: 9, durationMs: 0, onUpdate: (v) => jump.push(v) });
    tweens.update(1050);
    expect(jump).toEqual([9]);
  });

  test("clear drops every tween and handles thousands of them", () => {
    const tweens = createTweens();
    let updates = 0;
    for (let i = 0; i < 10_000; i++) tweens.add({ from: 0, to: 1, durationMs: 10 + (i % 50), onUpdate: () => updates++ });
    expect(tweens.active).toBe(10_000);
    tweens.update(5);
    expect(updates).toBe(10_000);
    tweens.update(100);
    expect(tweens.active).toBe(0);
    tweens.add({ from: 0, to: 1, durationMs: 10, onUpdate: () => {} });
    tweens.clear();
    expect(tweens.active).toBe(0);
  });
});
