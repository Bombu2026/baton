// Where an employee's hand is, and how to pose an arm so the hand lands on a point. The art
// kit draws a figure from joint angles; the relay needs the reverse: the baton tip must reach
// the white line on the exact tick, so the arm is solved for the hand.

import { STAFF_BATON_LENGTH, batonPoint, clamp, type ArmPose, type EmployeeLook, type HandShape, type LegPose, type StaffPose, type Vec } from "@baton/art";

/** The kit places the hand this far past the wrist, along the forearm. */
const HAND_PAST_WRIST = 8;
const ANKLE_FOOT = 8;
const SOLE = 12;

export interface Figure {
  /** Ground point under the hips, art units. */
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly look: EmployeeLook;
  readonly pose: StaffPose;
}

function lowestAnkle(look: EmployeeLook, legs: readonly LegPose[]): number {
  const b = look.build;
  return Math.max(...legs.map((l) => Math.sin(l.thigh) * b.thigh + Math.sin(l.shin) * b.shin + Math.max(0, Math.sin(l.foot)) * ANKLE_FOOT));
}

/** Same transform as drawEmployee: body space (hips at the origin, y down) to world. */
export function bodyToWorld(f: Figure, bx: number, by: number): Vec {
  const ground = lowestAnkle(f.look, [f.pose.nearLeg, f.pose.farLeg]) + SOLE;
  const s = f.scale;
  return [f.x + s * f.pose.squash[0] * bx, f.y + s * (Math.min(0, f.pose.lift) - ground) + s * f.pose.squash[1] * by];
}

export function worldToBody(f: Figure, wx: number, wy: number): Vec {
  const ground = lowestAnkle(f.look, [f.pose.nearLeg, f.pose.farLeg]) + SOLE;
  const s = f.scale;
  return [(wx - f.x) / (s * f.pose.squash[0]), (wy - f.y - s * (Math.min(0, f.pose.lift) - ground)) / (s * f.pose.squash[1])];
}

const nearShoulder = (look: EmployeeLook): Vec => [-look.build.shoulder * 0.42, -look.build.torsoH + 12];

const rotate = (x: number, y: number, a: number): Vec => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y];

/** Near hand in body space, after the lean, exactly where the kit draws it. */
export function nearHand(look: EmployeeLook, pose: StaffPose): Vec {
  const b = look.build;
  const [sx, sy] = nearShoulder(look);
  const ex = sx + Math.cos(pose.near.upper) * b.upperArm;
  const ey = sy + Math.sin(pose.near.upper) * b.upperArm;
  const reach = b.forearm + HAND_PAST_WRIST;
  return rotate(ex + Math.cos(pose.near.lower) * reach, ey + Math.sin(pose.near.lower) * reach, pose.lean);
}

/**
 * Two-bone solve for the near arm: angles that put the hand on `target` (body space, after
 * the lean). Out-of-reach targets get the straight arm pointing at them. The elbow bends down.
 */
export function reachNear(look: EmployeeLook, lean: number, target: Vec, hand: HandShape): ArmPose {
  const b = look.build;
  const l1 = b.upperArm;
  const l2 = b.forearm + HAND_PAST_WRIST;
  const [sx, sy] = nearShoulder(look);
  const [tx, ty] = rotate(target[0], target[1], -lean);
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = clamp(Math.sqrt(dx * dx + dy * dy), Math.abs(l1 - l2) + 0.5, l1 + l2 - 0.5);
  const base = Math.atan2(dy, dx);
  const bend = Math.acos(clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1));
  const pick = (upper: number): ArmPose => {
    const ex = sx + Math.cos(upper) * l1;
    const ey = sy + Math.sin(upper) * l1;
    return { upper, lower: Math.atan2(sy + Math.sin(base) * dist - ey, sx + Math.cos(base) * dist - ex), hand };
  };
  const a = pick(base + bend);
  const c = pick(base - bend);
  return Math.sin(a.upper) >= Math.sin(c.upper) ? a : c;
}

/** World position of the near hand. */
export function handWorld(f: Figure): Vec {
  const [hx, hy] = nearHand(f.look, f.pose);
  return bodyToWorld(f, hx, hy);
}

/** Angle of a baton held in the near hand, in world space (the kit adds the lean). */
export const heldAngle = (pose: StaffPose): number => pose.lean + pose.batonAngle;

/** World length of the baton the kit draws in a hand at this scale. */
export const heldLength = (scale: number): number => STAFF_BATON_LENGTH * scale;

/** A named point of the baton held in the near hand, in world space. */
export function heldPoint(f: Figure, point: "tip" | "sleeve" | "center" | "butt"): Vec {
  const [hx, hy] = handWorld(f);
  return batonPoint(point, { x: hx, y: hy, angle: heldAngle(f.pose), length: heldLength(f.scale), pivot: "sleeve" });
}
