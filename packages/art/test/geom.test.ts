import { describe, expect, test } from "bun:test";
import { apply, blinkAt, hash01, joints, lerpAngle, mat, matScale, mul, reach, seeded, stretch, trailAngle } from "../src/geom";

describe("matrices", () => {
  test("mat translates, rotates and scales a point", () => {
    const [x, y] = apply(mat(10, 20, Math.PI / 2, 2), 1, 0);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(22);
  });

  test("mul applies the right-hand matrix first", () => {
    const m = mul(mat(100, 0), mat(0, 0, 0, 3));
    expect(apply(m, 1, 1)).toEqual([103, 3]);
    expect(matScale(mat(0, 0, 0.7, 2))).toBeCloseTo(2);
  });
});

describe("two-bone reach", () => {
  test("the wrist lands on a reachable target", () => {
    const limb = reach([0, 0], [50, 30], 40, 38, 1);
    const j = joints(limb);
    expect(j.wx).toBeCloseTo(50, 5);
    expect(j.wy).toBeCloseTo(30, 5);
  });

  test("an out-of-reach target straightens the arm without stretching it", () => {
    const limb = reach([0, 0], [500, 0], 40, 38, -1);
    const j = joints(limb);
    expect(Math.hypot(j.wx, j.wy)).toBeLessThanOrEqual(78);
    expect(limb.l1 + limb.l2).toBe(78);
  });
});

describe("easing helpers", () => {
  test("lerpAngle takes the short way round", () => {
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(Math.PI, 1);
  });

  test("stretch narrows as it grows taller", () => {
    const [sx, sy] = stretch(1.3);
    expect(sy).toBeCloseTo(1.3);
    expect(sx).toBeLessThan(1);
  });

  test("trailAngle points away from a fast motion and keeps the rest angle when still", () => {
    expect(trailAngle(1, 0, 0)).toBe(1);
    expect(Math.cos(trailAngle(Math.PI / 2, 1000, 0))).toBeLessThan(0);
  });
});

describe("noise and blinks", () => {
  test("hash01 is deterministic and in [0, 1)", () => {
    for (let i = -50; i < 50; i++) {
      const v = hash01(i);
      expect(v).toBe(hash01(i));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    const r = seeded(7);
    expect(r()).not.toBe(r());
  });

  test("blinkAt stays in [0, 1] and blinks within ten seconds", () => {
    let max = 0;
    for (let t = 0; t < 10; t += 0.01) {
      const b = blinkAt(t, 3);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
      max = Math.max(max, b);
    }
    expect(max).toBeGreaterThan(0.9);
  });
});
