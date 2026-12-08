// Poses for the relay, built on the kit's staff rig: a run cycle driven by distance (no foot
// skating, faster legs at higher speed), the arm held out with the baton for the handoff, the
// receiver's open hand waiting on the line, reactions, and a crouch to pick up a dropped baton.

import { hipHeight, lerpAngle, lerpStaffPose, smoothstep, staffPose, type ArmPose, type EmployeeLook, type StaffPose, type Vec } from "@baton/art";
import { heldLength, reachNear, worldToBody, type Figure } from "./render-rig";
import { FEET_Y, RUNNER_TIP, SCALE } from "./render-world";

/** Art units of ground covered by one full run cycle (two strides) at the relay scale. */
const CYCLE = 240;
/** The kit's run cycle lasts half a second. */
const KIT_RUN_PERIOD = 0.5;
const DOWN = Math.PI / 2;
/** A baton held out straight, white tip forward, handle down. */
const FORWARD = Math.PI;
/** Distance from the fist (mint sleeve) to the white tip, as a share of the baton length. */
export const SLEEVE_TO_TIP = 0.815;

/** Hips x of the n-th foot strike: the leading leg plants a quarter cycle in, then every half cycle. */
export const footStrike = (hipsX: number): number => Math.floor((hipsX - CYCLE / 4) / (CYCLE / 2));

/** Kit time that puts the run cycle at the right phase for hips at world x. */
export const strideTime = (hipsX: number): number => (hipsX / CYCLE) * KIT_RUN_PERIOD;

/** World height of the baton during a handoff: between both runners' hips. */
export function handoffY(a: EmployeeLook, b: EmployeeLook): number {
  return FEET_Y - SCALE * ((hipHeight(a.build) + hipHeight(b.build)) / 2 + 2);
}

function withNearArm(pose: StaffPose, near: ArmPose, k: number): StaffPose {
  return {
    ...pose,
    near: { upper: lerpAngle(pose.near.upper, near.upper, k), lower: lerpAngle(pose.near.lower, near.lower, k), hand: k > 0.5 ? near.hand : pose.near.hand },
  };
}

const figure = (look: EmployeeLook, x: number, pose: StaffPose): Figure => ({ x, y: FEET_Y, scale: SCALE, look, pose });

/**
 * Runner with the baton. `present` (0..1) swings the arm from the pump to straight out,
 * fist at (handX, handY) so the tip leads by a fixed distance.
 */
export function runnerFigure(look: EmployeeLook, hipsX: number, present: number, handY: number): Figure {
  const base = staffPose("run", strideTime(hipsX));
  if (present <= 0) return figure(look, hipsX, base);
  const k = smoothstep(present);
  const steady = { ...base, batonAngle: base.batonAngle + (FORWARD - base.lean - base.batonAngle) * k };
  const f = figure(look, hipsX, steady);
  const handX = hipsX + RUNNER_HAND_AHEAD;
  const target = worldToBody(f, handX, handY);
  return figure(look, hipsX, withNearArm(steady, reachNear(look, steady.lean, target, "grip"), k));
}

/** Fist ahead of the hips when the arm is held out; with SLEEVE_TO_TIP it gives RUNNER_TIP. */
export const RUNNER_HAND_AHEAD = RUNNER_TIP - SLEEVE_TO_TIP * heldLength(SCALE);

/** Receiver in the zone: waits looking back, then reaches, open hand on the line. */
export function receiverFigure(look: EmployeeLook, hipsX: number, reach: number, hand: Vec, t: number): Figure {
  const k = smoothstep(reach);
  const base = lerpStaffPose(staffPose("wait", t), staffPose("reach", t), k);
  const f = figure(look, hipsX, base);
  const arm = reachNear(look, base.lean, worldToBody(f, hand[0], hand[1]), "open");
  return figure(look, hipsX, withNearArm(base, arm, k));
}

/** New carrier pulling away: reach blends into the run, baton in the near fist. */
export function pullAwayFigure(look: EmployeeLook, hipsX: number, k: number, hand: Vec, t: number): Figure {
  const reach = receiverFigure(look, hipsX, 1, hand, t).pose;
  const run = staffPose("run", strideTime(hipsX));
  const pose = lerpStaffPose(reach, run, smoothstep(k));
  return figure(look, hipsX, { ...pose, hold: "near", lookBack: k < 0.4, batonAngle: lerpAngle(FORWARD - pose.lean, run.batonAngle, smoothstep(k)) });
}

export type Reaction = "cheer" | "pump" | "shrug" | "dismay";

function reactionPose(r: Reaction, t: number): StaffPose {
  if (r === "cheer") return staffPose("cheer", t);
  if (r === "dismay") return staffPose("drop", t);
  const idle = staffPose("idle", t);
  if (r === "shrug") return { ...idle, expression: "neutral", headTilt: 0.1 };
  const cheer = staffPose("cheer", t * 0.6);
  return { ...lerpStaffPose(idle, cheer, 0.5), far: cheer.far, near: idle.near, expression: "delighted" };
}

/** Runner after the handoff: the stride settles into a reaction. No baton any more. */
export function settleFigure(look: EmployeeLook, hipsX: number, k: number, r: Reaction, t: number): Figure {
  const run = staffPose("run", strideTime(hipsX));
  const pose = lerpStaffPose(run, reactionPose(r, t), smoothstep(k));
  return figure(look, hipsX, { ...pose, hold: null, dropped: false });
}

/** Bending to pick the baton up from the track, near hand on its sleeve. */
export function crouchFigure(look: EmployeeLook, hipsX: number, k: number, hand: Vec, t: number): Figure {
  const wait = staffPose("drop", t);
  const bend: StaffPose = {
    ...staffPose("reach", t),
    lean: 0.72,
    lift: 0,
    squash: [1.03, 0.97],
    lookBack: false,
    nearLeg: { thigh: DOWN - 0.95, shin: DOWN + 0.55, foot: 0 },
    farLeg: { thigh: DOWN - 0.35, shin: DOWN + 0.95, foot: 0.1 },
    far: { upper: DOWN - 0.4, lower: DOWN + 0.3, hand: "fist" },
    expression: "focused",
    dropped: false,
  };
  const pose = lerpStaffPose({ ...wait, dropped: false }, bend, smoothstep(k));
  const f = figure(look, hipsX, pose);
  const arm = reachNear(look, pose.lean, worldToBody(f, hand[0], hand[1]), k > 0.8 ? "grip" : "open");
  return figure(look, hipsX, withNearArm(pose, arm, smoothstep(k)));
}

/** Waiting at the start before the first leg: ready stance, baton in hand. */
export function readyFigure(look: EmployeeLook, hipsX: number, t: number): Figure {
  const idle = staffPose("idle", t);
  const run = staffPose("run", 0.06);
  const set = lerpStaffPose(idle, run, 0.35);
  return figure(look, hipsX, { ...set, hold: "near", lift: 0, batonAngle: idle.batonAngle, near: idle.near, expression: "focused" });
}

/** Anchor after the last handoff: runs on, slows down and celebrates. */
export function anchorFigure(look: EmployeeLook, hipsX: number, k: number, t: number): Figure {
  const run = staffPose("run", strideTime(hipsX));
  const pose = lerpStaffPose(run, staffPose("cheer", t), smoothstep(k));
  return figure(look, hipsX, pose);
}
