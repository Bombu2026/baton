// Who stands where, in which pose, and where the baton is, for one display tick. Pure: the
// drawing code only paints what this returns. The baton is never lost: it is in a fist,
// sliding from one fist to the other, tumbling through the air or lying on the track.

import { clamp, lerp, lerpAngle, smoothstep, type Vec } from "@baton/art";
import { carrierOf } from "./render-cast";
import {
  anchorFigure,
  crouchFigure,
  handoffY,
  pullAwayFigure,
  readyFigure,
  receiverFigure,
  runnerFigure,
  settleFigure,
  type Reaction,
} from "./render-poses";
import { heldAngle, heldLength, heldPoint, handWorld, type Figure } from "./render-rig";
import {
  cameraAt,
  FEET_Y,
  HITSTOP,
  legsOf,
  momentOf,
  RECEIVER_HIPS,
  RUNNER_TIP,
  SCALE,
  tipAt,
  type Leg,
  type Moment,
} from "./render-world";
import { HANDOFF_PAUSE_TICKS, type PassState } from "./rules";
import { GRADE } from "./rules-scoring";

/** Ticks before the ideal one when the runner holds the baton out, and the receiver reaches. */
const PRESENT_TICKS = 48;
const PRESENT_BLEND = 14;
const REACH_TICKS = 54;
const REACH_BLEND = 16;
/** Ticks for the baton to slide from one fist into the other after the freeze. */
const TRANSFER = 6;
const PULL_BLEND = 9;
const SETTLE_TICKS = 24;
/** Ticks for a dropped baton to hit the track. */
export const FALL = 12;
const BOUNCE = 6;
const PICK_START = 10;
const PICK_AT = 19;
/** The dropped baton lands just in front of the receiver's feet. */
const LAND_AHEAD = 120;
const FALL_ARC = 150;
const FALL_TURNS = 2.5;
const TENSION_TICKS = 70;
const TICKS_PER_SECOND = 60;

export interface Actor {
  readonly figure: Figure;
  /** The kit draws the baton in this actor's near fist. */
  readonly holds: boolean;
  readonly seed: number;
}

/** Baton out of any hand, world placement of its centre (or ground contact when lying). */
export type Loose =
  | { readonly kind: "slide"; readonly x: number; readonly y: number; readonly angle: number }
  | { readonly kind: "air"; readonly x: number; readonly y: number; readonly angle: number; readonly spin: number }
  | { readonly kind: "lying"; readonly x: number; readonly y: number; readonly hop: number };

export interface Stage {
  readonly moment: Moment;
  readonly camera: number;
  /** Back to front. */
  readonly actors: readonly Actor[];
  readonly loose: Loose | null;
  /** World point of the baton, for effects and the focus of the camera punch. */
  readonly baton: Vec;
  /** Handoff height of the leg on stage. */
  readonly handY: number;
  /** 0 far from the line, 1 on it. */
  readonly tension: number;
  readonly inZone: boolean;
}

const BATON_LENGTH = heldLength(SCALE);

function settleReaction(grade: number): Reaction {
  if (grade === GRADE.PERFECT) return "cheer";
  if (grade === GRADE.GOOD) return "pump";
  if (grade === GRADE.DROPPED) return "dismay";
  return "shrug";
}

/** Runner of a finished leg, slowing to a stop and reacting. */
function settled(leg: Leg, index: number, grade: number, error: number, since: number, t: number): Actor {
  const look = carrierOf(index);
  const hips = leg.line + error * leg.speed - RUNNER_TIP;
  const stop = grade === GRADE.DROPPED ? 8 : SETTLE_TICKS;
  const u = clamp(since - HITSTOP, 0, stop);
  const x = hips + leg.speed * (u - (u * u) / (2 * stop));
  return { figure: settleFigure(look, x, u / (stop * 0.6), settleReaction(grade), t), holds: false, seed: index };
}

function waiting(legs: readonly Leg[], index: number, t: number): Actor | null {
  const leg = legs[index];
  if (leg === undefined) return null;
  const hand: Vec = [leg.line, handoffY(carrierOf(index), carrierOf(index + 1))];
  return { figure: receiverFigure(carrierOf(index + 1), leg.line + RECEIVER_HIPS, 0, hand, t), holds: false, seed: index + 1 };
}

function runStage(state: PassState, m: Moment, legs: readonly Leg[], t: number): Omit<Stage, "moment" | "camera"> {
  const leg = legs[m.leg]!;
  const handY = handoffY(carrierOf(m.leg), carrierOf(m.leg + 1));
  const tip = tipAt(leg, m.u);
  const present = (m.u - (leg.approach - PRESENT_TICKS)) / PRESENT_BLEND;
  const runner = runnerFigure(carrierOf(m.leg), tip - RUNNER_TIP, present, handY);
  const reach = (m.u - (leg.approach - REACH_TICKS)) / REACH_BLEND;
  const beckon = reach > 1 ? Math.sin(t * 22) * 3 : 0;
  const receiver = receiverFigure(carrierOf(m.leg + 1), leg.line + RECEIVER_HIPS, reach, [leg.line, handY + beckon], t);
  const actors: Actor[] = [];
  const prev = legs[m.leg - 1];
  if (prev !== undefined && Number.isFinite(m.sincePrev)) {
    actors.push(settled(prev, m.leg - 1, state.grades[m.leg - 1] ?? GRADE.NONE, state.lastError, m.sincePrev, t));
  }
  actors.push({ figure: receiver, holds: false, seed: m.leg + 1 }, { figure: runner, holds: true, seed: m.leg });
  const off = m.u - leg.approach;
  return {
    actors,
    loose: null,
    baton: heldPoint(runner, "center"),
    handY,
    tension: smoothstep((m.u - (leg.approach - TENSION_TICKS)) / TENSION_TICKS),
    inZone: Math.abs(off) <= leg.halfWidth + 0.5,
  };
}

function leadInStage(legs: readonly Leg[], t: number): Omit<Stage, "moment" | "camera"> {
  const leg = legs[0]!;
  const runner = readyFigure(carrierOf(0), leg.start - RUNNER_TIP, t);
  const receiver = waiting(legs, 0, t);
  return {
    actors: receiver ? [receiver, { figure: runner, holds: true, seed: 0 }] : [{ figure: runner, holds: true, seed: 0 }],
    loose: null,
    baton: heldPoint(runner, "center"),
    handY: handoffY(carrierOf(0), carrierOf(1)),
    tension: 0,
    inZone: false,
  };
}

/** The ended leg's runner, frozen on the impact with the baton still in hand. */
function frozenRunner(leg: Leg, index: number, error: number, handY: number): Figure {
  const elapsed = leg.approach + error;
  return runnerFigure(carrierOf(index), tipAt(leg, elapsed) - RUNNER_TIP, (elapsed - (leg.approach - PRESENT_TICKS)) / PRESENT_BLEND, handY);
}

function handoffStage(m: Moment, legs: readonly Leg[], t: number): Omit<Stage, "moment" | "camera"> {
  const leg = legs[m.leg]!;
  const handY = handoffY(carrierOf(m.leg), carrierOf(m.leg + 1));
  const tipX = leg.line + m.error * leg.speed;
  const hand: Vec = [tipX - 4, handY];
  const next = legs[m.leg + 1];
  const tFrozen = t - m.u / TICKS_PER_SECOND;
  const actors: Actor[] = [];
  const upcoming = waiting(legs, m.leg + 1, t);
  if (upcoming) actors.push(upcoming);
  if (m.u < HITSTOP) {
    const runner = frozenRunner(leg, m.leg, m.error, handY);
    const receiver = receiverFigure(carrierOf(m.leg + 1), leg.line + RECEIVER_HIPS, 1, hand, tFrozen);
    actors.push({ figure: receiver, holds: false, seed: m.leg + 1 }, { figure: runner, holds: true, seed: m.leg });
    return { actors, loose: null, baton: heldPoint(runner, "center"), handY, tension: 1, inZone: true };
  }
  const u = m.u - HITSTOP;
  const span = HANDOFF_PAUSE_TICKS - HITSTOP;
  const speed = next?.speed ?? leg.speed;
  const run = Math.min(u, span);
  const hips = leg.line + RECEIVER_HIPS + 0.5 * (speed / span) * run * run + Math.max(0, u - span) * speed;
  const carrier = next === undefined && u > 40 ? anchorFigure(carrierOf(m.leg + 1), hips - anchorBrake(u), (u - 40) / 30, t) : pullAwayFigure(carrierOf(m.leg + 1), hips, u / PULL_BLEND, hand, t);
  actors.push(settled(leg, m.leg, m.grade, m.error, m.u, t));
  if (u >= TRANSFER) {
    actors.push({ figure: carrier, holds: true, seed: m.leg + 1 });
    return { actors, loose: null, baton: heldPoint(carrier, "center"), handY, tension: 0, inZone: false };
  }
  actors.push({ figure: carrier, holds: false, seed: m.leg + 1 });
  const from = frozenRunner(leg, m.leg, m.error, handY);
  const a = heldPoint(from, "center");
  const b = heldPoint(carrier, "center");
  const k = smoothstep(u / TRANSFER);
  const loose: Loose = { kind: "slide", x: lerp(a[0], b[0], k), y: lerp(a[1], b[1], k), angle: lerpAngle(heldAngle(from.pose), heldAngle(carrier.pose), k) };
  return { actors, loose, baton: [loose.x, loose.y], handY, tension: 0, inZone: false };
}

/** The anchor slows down after the last handoff, then stands and cheers. */
const anchorBrake = (u: number): number => {
  const k = clamp((u - 40) / 30, 0, 1);
  return k * k * 120;
};

function dropStage(m: Moment, legs: readonly Leg[], t: number): Omit<Stage, "moment" | "camera"> {
  const leg = legs[m.leg]!;
  const handY = handoffY(carrierOf(m.leg), carrierOf(m.leg + 1));
  const from = frozenRunner(leg, m.leg, m.error, handY);
  const start = heldPoint(from, "center");
  const hipsR = leg.line + RECEIVER_HIPS;
  const land = landingPoint(leg);
  const actors: Actor[] = [];
  const upcoming = waiting(legs, m.leg + 1, t);
  if (upcoming) actors.push(upcoming);
  actors.push(settled(leg, m.leg, GRADE.DROPPED, m.error, m.u + HITSTOP, t));
  const loose = fallingBaton(m.u, start, land);
  const grab: Vec = [land[0] - BATON_LENGTH * 0.22, land[1] - 12];
  const pick = (m.u - PICK_START) / (PICK_AT - PICK_START);
  const crouch = crouchFigure(carrierOf(m.leg + 1), hipsR, pick, grab, t);
  if (m.u < PICK_AT) {
    actors.push({ figure: crouch, holds: false, seed: m.leg + 1 });
    return { actors, loose, baton: [loose.x, loose.y], handY, tension: 0, inZone: false };
  }
  const rise = runnerFigure(carrierOf(m.leg + 1), hipsR, 0, handY);
  const k = smoothstep((m.u - PICK_AT) / (HANDOFF_PAUSE_TICKS - PICK_AT));
  const pose = { ...rise.pose, lean: lerp(crouch.pose.lean, rise.pose.lean, k), lift: rise.pose.lift * k };
  const carrier = { ...rise, pose };
  actors.push({ figure: carrier, holds: true, seed: m.leg + 1 });
  return { actors, loose: null, baton: handWorld(carrier), handY, tension: 0, inZone: false };
}

/** Where a dropped baton hits the track: just in front of the receiver's feet. */
export const landingPoint = (leg: Leg): Vec => [leg.line + RECEIVER_HIPS + LAND_AHEAD, FEET_Y - 6];

function fallingBaton(u: number, start: Vec, land: Vec): Loose & { readonly x: number; readonly y: number } {
  if (u < FALL) {
    const w = u / FALL;
    return { kind: "air", x: lerp(start[0], land[0], w), y: lerp(start[1], land[1] - 20, w * w) - FALL_ARC * 4 * w * (1 - w) * 0.6, angle: Math.PI + w * FALL_TURNS * Math.PI * 2, spin: 30 };
  }
  const b = clamp((u - FALL) / BOUNCE, 0, 1);
  return { kind: "lying", x: land[0], y: land[1], hop: Math.sin(b * Math.PI) * 26 * (1 - b * 0.3) };
}

export function stageAt(state: PassState, T: number, frozenT = T): Stage {
  const m = momentOf(state, T);
  const legs = legsOf(state);
  const t = frozenT / TICKS_PER_SECOND;
  const camera = cameraAt(state, m);
  if (m.phase === "lead-in") return { moment: m, camera, ...leadInStage(legs, t) };
  if (m.phase === "run") return { moment: m, camera, ...runStage(state, m, legs, t) };
  if (m.grade === GRADE.DROPPED) return { moment: m, camera, ...dropStage(m, legs, t) };
  return { moment: m, camera, ...handoffStage(m, legs, t) };
}
