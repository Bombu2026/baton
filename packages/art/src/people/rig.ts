// Staff poses: a run cycle with knees, waiting in the relay zone, reaching back for the
// baton, cheering, and dropping it. Body space: origin at the hips, y down, facing right.

import { clamp, lerp, lerpAngle, type Vec } from "../geom";
import type { CeoExpression } from "../ceo/face";

export type StaffPoseName = "run" | "wait" | "reach" | "cheer" | "drop" | "idle";
export const STAFF_POSES: readonly StaffPoseName[] = ["run", "wait", "reach", "cheer", "drop", "idle"];

export type HandShape = "fist" | "open" | "grip";

export interface ArmPose {
  /** Upper arm direction (radians, 0 = right, PI/2 = down). */
  readonly upper: number;
  readonly lower: number;
  readonly hand: HandShape;
}

export interface LegPose {
  readonly thigh: number;
  readonly shin: number;
  /** Foot rotation, 0 = flat pointing right. */
  readonly foot: number;
}

export interface StaffPose {
  readonly lean: number;
  readonly lift: number;
  readonly squash: Vec;
  readonly headTilt: number;
  /** Head turned to look behind (mirrored). */
  readonly lookBack: boolean;
  readonly near: ArmPose;
  readonly far: ArmPose;
  readonly nearLeg: LegPose;
  readonly farLeg: LegPose;
  /** Which hand holds the baton, if any. */
  readonly hold: "near" | "far" | null;
  /** Baton angle in body space (PI/2: white tip up, handle to the front). */
  readonly batonAngle: number;
  /** "grip": held by the side handle, shaft along the forearm (tonfa hold); "sleeve": fist round the mint sleeve. */
  readonly batonGrip: "grip" | "sleeve";
  /** The baton lies on the ground in front of the feet. */
  readonly dropped: boolean;
  /** Secondary motion for hair and lanyard, -1..1. */
  readonly bounce: number;
  readonly expression: CeoExpression;
}

const DOWN = Math.PI / 2;

/** One leg of the run cycle. Recovery folds the knee, stance keeps it nearly straight. */
export function runLeg(phase: number): LegPose {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const thigh = DOWN - 0.8 * s;
  const fold = c > 0 ? c ** 1.4 : 0;
  const shin = thigh + 0.16 + 1.7 * fold + (s < 0 ? -0.12 * s : 0);
  return { thigh, shin, foot: (shin - DOWN) * 0.55 - 0.1 * fold };
}

/** Arms pump against the legs: near arm back when the near leg is forward. */
export function runArm(phase: number, hand: HandShape): ArmPose {
  const s = Math.sin(phase);
  const upper = DOWN + 0.9 * s;
  return { upper, lower: upper - 1.55 + 0.25 * s, hand };
}

const RUN_PERIOD = 0.5;

/** Run cycle position in radians at time t (seconds). */
export const runPhase = (t: number, speed = 1): number => (t * speed * Math.PI * 2) / RUN_PERIOD;

const STAND: LegPose = { thigh: DOWN - 0.04, shin: DOWN + 0.02, foot: 0 };

function run(t: number): StaffPose {
  const ph = runPhase(t);
  return {
    lean: 0.16,
    lift: -3 + 4 * Math.cos(ph * 2),
    squash: [1, 1],
    headTilt: -0.06 + Math.cos(ph * 2) * 0.03,
    lookBack: false,
    near: runArm(ph, "grip"),
    far: runArm(ph + Math.PI, "fist"),
    nearLeg: runLeg(ph),
    farLeg: runLeg(ph + Math.PI),
    hold: "near",
    batonAngle: clamp(runArm(ph, "grip").lower + Math.PI / 2 + 0.3, Math.PI - 0.5, Math.PI + 0.35),
    batonGrip: "sleeve",
    dropped: false,
    bounce: Math.sin(ph * 2),
    expression: "focused",
  };
}

function wait(t: number): StaffPose {
  const sway = Math.sin(t * 5);
  return {
    lean: 0.2,
    lift: 0,
    squash: [1.01, 0.99],
    headTilt: 0.05,
    lookBack: true,
    near: { upper: DOWN + 0.55 + sway * 0.04, lower: DOWN + 0.2, hand: "open" },
    far: { upper: DOWN - 0.35, lower: DOWN - 1.3, hand: "fist" },
    nearLeg: { thigh: DOWN + 0.32, shin: DOWN + 0.62, foot: 0.05 },
    farLeg: { thigh: DOWN - 0.55, shin: DOWN + 0.12, foot: 0 },
    hold: null,
    batonAngle: Math.PI / 2,
    batonGrip: "sleeve",
    dropped: false,
    bounce: sway * 0.4,
    expression: "focused",
  };
}

function reach(t: number): StaffPose {
  const k = Math.sin(t * 6) * 0.04;
  return {
    lean: 0.22,
    lift: 8,
    squash: [1, 1],
    headTilt: 0.1,
    lookBack: true,
    near: { upper: Math.PI - 0.55 + k, lower: Math.PI - 0.45 + k, hand: "open" },
    far: { upper: DOWN - 0.6, lower: DOWN - 1.6, hand: "fist" },
    nearLeg: { thigh: DOWN + 0.5, shin: DOWN + 0.62, foot: 0.08 },
    farLeg: { thigh: DOWN - 0.62, shin: DOWN + 0.05, foot: 0 },
    hold: null,
    batonAngle: Math.PI / 2,
    batonGrip: "sleeve",
    dropped: false,
    bounce: 0,
    expression: "focused",
  };
}

function cheer(t: number): StaffPose {
  const hop = Math.abs(Math.sin(t * 5.5));
  return {
    lean: -0.04,
    lift: -hop * 22,
    squash: [1 - hop * 0.04 + (1 - hop) * 0.03, 1 + hop * 0.06 - (1 - hop) * 0.04],
    headTilt: -0.14,
    lookBack: false,
    near: { upper: -DOWN - 0.75, lower: -DOWN - 0.45, hand: "grip" },
    far: { upper: -DOWN + 0.85, lower: -DOWN + 0.55, hand: "fist" },
    nearLeg: { thigh: DOWN + 0.25 * hop, shin: DOWN + 0.55 * hop, foot: 0.2 * hop },
    farLeg: { thigh: DOWN - 0.3 * hop, shin: DOWN + 0.35 * hop, foot: 0.1 * hop },
    hold: "near",
    batonAngle: Math.PI / 2 + 0.5,
    batonGrip: "sleeve",
    dropped: false,
    bounce: hop * 2 - 1,
    expression: "delighted",
  };
}

function drop(t: number): StaffPose {
  const shake = Math.sin(t * 18) * 0.03;
  return {
    lean: -0.08,
    lift: 3,
    squash: [1.03, 0.97],
    headTilt: 0.06 + shake,
    lookBack: false,
    near: { upper: -DOWN - 0.75, lower: 0.25, hand: "open" },
    far: { upper: -DOWN + 0.95, lower: Math.PI - 0.35, hand: "open" },
    nearLeg: { thigh: DOWN + 0.12, shin: DOWN - 0.12, foot: 0 },
    farLeg: { thigh: DOWN - 0.14, shin: DOWN + 0.14, foot: 0 },
    hold: null,
    batonAngle: Math.PI / 2,
    batonGrip: "sleeve",
    dropped: true,
    bounce: 0,
    expression: "surprised",
  };
}

function idle(t: number): StaffPose {
  const breath = Math.sin(t * 2.2);
  return {
    lean: 0,
    lift: breath * 0.8,
    squash: [1 - breath * 0.006, 1 + breath * 0.01],
    headTilt: -0.02,
    lookBack: false,
    near: { upper: DOWN + 0.12, lower: DOWN - 0.2, hand: "grip" },
    far: { upper: DOWN - 0.12, lower: DOWN - 0.05, hand: "fist" },
    nearLeg: STAND,
    farLeg: { thigh: DOWN + 0.06, shin: DOWN + 0.06, foot: 0 },
    hold: "near",
    batonAngle: DOWN + 0.4,
    batonGrip: "sleeve",
    dropped: false,
    bounce: breath * 0.3,
    expression: "neutral",
  };
}

const POSES: Readonly<Record<StaffPoseName, (t: number) => StaffPose>> = { run, wait, reach, cheer, drop, idle };

export function staffPose(name: StaffPoseName, t = 0): StaffPose {
  return POSES[name](t);
}

const lerpArm = (a: ArmPose, b: ArmPose, k: number): ArmPose => ({
  upper: lerpAngle(a.upper, b.upper, k),
  lower: lerpAngle(a.lower, b.lower, k),
  hand: k < 0.5 ? a.hand : b.hand,
});
const lerpLeg = (a: LegPose, b: LegPose, k: number): LegPose => ({
  thigh: lerpAngle(a.thigh, b.thigh, k),
  shin: lerpAngle(a.shin, b.shin, k),
  foot: lerp(a.foot, b.foot, k),
});

/** Blend two staff poses: numbers interpolate, flags switch halfway. */
export function lerpStaffPose(a: StaffPose, b: StaffPose, k: number): StaffPose {
  const t = clamp(k, 0, 1);
  const pick = <T>(x: T, y: T): T => (t < 0.5 ? x : y);
  return {
    lean: lerp(a.lean, b.lean, t),
    lift: lerp(a.lift, b.lift, t),
    squash: [lerp(a.squash[0], b.squash[0], t), lerp(a.squash[1], b.squash[1], t)],
    headTilt: lerp(a.headTilt, b.headTilt, t),
    lookBack: pick(a.lookBack, b.lookBack),
    near: lerpArm(a.near, b.near, t),
    far: lerpArm(a.far, b.far, t),
    nearLeg: lerpLeg(a.nearLeg, b.nearLeg, t),
    farLeg: lerpLeg(a.farLeg, b.farLeg, t),
    hold: pick(a.hold, b.hold),
    batonAngle: lerpAngle(a.batonAngle, b.batonAngle, t),
    batonGrip: pick(a.batonGrip, b.batonGrip),
    dropped: pick(a.dropped, b.dropped),
    bounce: lerp(a.bounce, b.bounce, t),
    expression: pick(a.expression, b.expression),
  };
}
