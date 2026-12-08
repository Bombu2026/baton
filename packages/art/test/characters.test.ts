import { describe, expect, test } from "bun:test";
import { fakeContext } from "./fake-canvas";
import { CEO_POSES, ceoPose, drawCeo, drawDizzyStars, drawImpact, faceSpec, lerpCeoPose, pawOf, type CeoExpression } from "../src/ceo";
import { EMPLOYEES, STAFF_POSES, drawEmployee, employee, lerpStaffPose, runLeg, staffPose } from "../src/people";

const EXPRESSIONS: readonly CeoExpression[] = ["neutral", "focused", "delighted", "surprised", "vexed", "dizzy"];

describe("CEO rig", () => {
  test("every pose keeps the same arm length (no stretched rotor arm)", () => {
    for (const name of CEO_POSES) {
      for (const t of [0, 0.2, 0.5]) {
        const p = ceoPose(name, t);
        expect(p.nearArm.l1 + p.nearArm.l2).toBe(78);
        expect(p.farArm.l1 + p.farArm.l2).toBe(78);
      }
    }
  });

  test("in fly and boost the paw holds the rotor by its side handle, under the hub", () => {
    for (const name of ["fly", "boost"] as const) {
      const p = ceoPose(name, 0);
      const paw = pawOf(p.nearArm);
      expect(p.baton?.view).toBe("rotor");
      expect(p.baton?.x).toBeCloseTo(paw[0], 0);
      expect((p.baton?.y ?? 0) < paw[1]).toBe(true);
    }
  });

  test("blending returns each end pose at 0 and 1", () => {
    const a = ceoPose("idle", 0);
    const b = ceoPose("cheer", 0.3);
    expect(lerpCeoPose(a, b, 0)).toEqual({ ...a, squash: [a.squash[0], a.squash[1]], headAt: [a.headAt[0], a.headAt[1]] });
    expect(lerpCeoPose(a, b, 1).expression).toBe(b.expression);
    expect(lerpCeoPose(a, b, 0.5).tilt).toBeCloseTo((a.tilt + b.tilt) / 2);
  });

  test("every pose and expression draws, both facings", () => {
    const f = fakeContext();
    for (const name of CEO_POSES) {
      for (const expression of EXPRESSIONS) {
        drawCeo(f.ctx, { x: 0, y: 0, pose: ceoPose(name, 0.3), expression, blink: 0.5, facing: -1, velocity: [300, -100], stretch: 1.1 });
      }
    }
    drawImpact(f.ctx, 0, 0, 40);
    drawDizzyStars(f.ctx, 0, 0, 1);
    expect(f.count("fill")).toBeGreaterThan(2000);
  });

  test("expressions differ", () => {
    const specs = EXPRESSIONS.map((e) => JSON.stringify(faceSpec(e)));
    expect(new Set(specs).size).toBe(EXPRESSIONS.length);
  });
});

describe("staff", () => {
  test("four distinct looks", () => {
    expect(EMPLOYEES.length).toBeGreaterThanOrEqual(4);
    expect(new Set(EMPLOYEES.map((e) => e.hairStyle)).size).toBe(EMPLOYEES.length);
    expect(new Set(EMPLOYEES.map((e) => e.skin)).size).toBe(EMPLOYEES.length);
    expect(new Set(EMPLOYEES.map((e) => e.top)).size).toBe(EMPLOYEES.length);
    expect(employee("nobody").id).toBe("intern");
  });

  test("the run cycle folds the knee on the way forward and straightens it in stance", () => {
    const recovery = runLeg(0);
    const stance = runLeg(Math.PI);
    expect(recovery.shin - recovery.thigh).toBeGreaterThan(1.4);
    expect(stance.shin - stance.thigh).toBeLessThan(0.4);
    expect(runLeg(Math.PI / 2).thigh).toBeLessThan(Math.PI / 2);
  });

  test("every look draws every pose, with and without baton", () => {
    const f = fakeContext();
    for (const look of EMPLOYEES) {
      for (const name of STAFF_POSES) {
        drawEmployee(f.ctx, { x: 0, y: 0, look, pose: staffPose(name, 0.2), blink: 1 });
        drawEmployee(f.ctx, { x: 0, y: 0, look, pose: staffPose(name, 0.2), baton: false, facing: -1, expression: "vexed" });
      }
    }
    expect(f.count("fill")).toBeGreaterThan(2000);
  });

  test("pose blending interpolates angles", () => {
    const a = staffPose("wait", 0);
    const b = staffPose("reach", 0);
    const m = lerpStaffPose(a, b, 0.5);
    expect(m.lean).toBeCloseTo((a.lean + b.lean) / 2);
    expect(lerpStaffPose(a, b, 1).near.hand).toBe(b.near.hand);
  });
});
