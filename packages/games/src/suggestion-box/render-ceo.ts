// The CEO at the bottom of the frame. He holds the baton out to the side, white tip up, swings
// it back as the drag grows, tosses it underhand on release, then cheers, points or sulks.
// He stands on the side of the box, so the aim never crosses his face. Art units.

import {
  armTo,
  batonPoint,
  blinkAt,
  ceoPose,
  drawCeo,
  GOLD,
  INK,
  groundShadow,
  lerpCeoPose,
  sparkle,
  type CeoBaton,
  type CeoExpression,
  type CeoPose,
  type Ctx,
  type Limb,
  type Vec,
} from "@baton/art";
import type { AimPreview } from "./aim";
import { FP, OUTCOME_CLEAN, OUTCOME_RIM, OUTCOME_TIMEOUT, POWER_MAX } from "./rules-physics";
import { PHASE_AIM, PHASE_FLIGHT, PHASE_OVER, type SuggestionState } from "./rules";
import { CEO_HELD, CEO_SCALE, LX, LY, coupleAt, phaseAge } from "./view";

const A = 3;
const NEAR_SHOULDER: Vec = [-30, -32];
const FAR_SHOULDER: Vec = [26, -34];
const ARM = 95;
/** Arm angle from the shoulder at the instant of release (radians, 0 = forward). */
const RELEASE_ANGLE = 0.165;
const BACK_SWING = 0.85;
const UP = Math.PI / 2;
const HOP_S = 0.34;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (k: number): number => {
  const x = clamp01(k);
  return x * x * (3 - 2 * x);
};

const UPPER_ARM = 40;
const FOREARM = 38;
const armAt = (from: Vec, a1: number, a2: number): Limb => ({ from, a1, a2, l1: UPPER_ARM, l2: FOREARM });
const pawAt = (angle: number): Vec => [FAR_SHOULDER[0] + Math.cos(angle) * ARM, FAR_SHOULDER[1] + Math.sin(angle) * ARM];
const RELEASE_PAW = pawAt(RELEASE_ANGLE);
/** The held baton leans its white tip away from the body, so the aim line clears the CEO. */
const LEAN = -0.25;
const RELEASE_CENTRE = batonPoint("center", { x: RELEASE_PAW[0], y: RELEASE_PAW[1], angle: UP + LEAN, length: CEO_HELD, pivot: "sleeve" });

export interface CeoPlace {
  readonly x: number;
  readonly y: number;
  readonly facing: 1 | -1;
  /** Extra height of a hop, art units (negative is up). */
  readonly hop: number;
}

/** The CEO stands so that the centre of his baton sits on the launch point at release. */
export function ceoPlace(facing: 1 | -1): CeoPlace {
  return { x: LX * A - facing * RELEASE_CENTRE[0] * CEO_SCALE, y: LY * A - RELEASE_CENTRE[1] * CEO_SCALE, facing, hop: 0 };
}

const facingFor = (boxX: number): 1 | -1 => (boxX >= LX * FP ? 1 : -1);

function held(paw: Vec, length: number, angle: number, layer: CeoBaton["layer"]): CeoBaton {
  return { view: "static", x: paw[0], y: paw[1], angle, length, pivot: "sleeve", flip: false, layer, spin: 0, blur: 0 };
}

/** Baton held out to the side, the other paw on the hip. */
function ready(t: number, batonLength: number): CeoPose {
  const breath = Math.sin(t * 2.2);
  const angle = RELEASE_ANGLE + Math.sin(t * 1.3) * 0.04;
  const paw = pawAt(angle);
  return {
    ...ceoPose("idle", t),
    farArm: armTo(FAR_SHOULDER, paw, -1),
    farPaw: "grip",
    farLayer: "front",
    nearArm: armTo(NEAR_SHOULDER, [-58, 8], 1),
    nearPaw: "paw",
    nearLayer: "front",
    headTilt: -0.08 + breath * 0.015,
    baton: batonLength > 1 ? held(paw, batonLength, UP + LEAN + Math.sin(t * 1.7) * 0.05, "chest") : null,
    expression: "focused",
  };
}

/** The drag swings the arm back like a pendulum; the body crouches and the paw trembles. */
function windUp(t: number, k: number): CeoPose {
  const shake = Math.sin(t * 53) * 0.03 * k;
  const angle = RELEASE_ANGLE + BACK_SWING * k + shake;
  const paw = pawAt(angle);
  const behind = angle > 1.7;
  const base = ready(t, CEO_HELD);
  return {
    ...base,
    farArm: armTo(FAR_SHOULDER, paw, -1),
    farLayer: behind ? "behind" : "front",
    nearArm: armAt(NEAR_SHOULDER, -0.5 - 0.5 * k, -0.7 - 0.4 * k),
    nearPaw: "point",
    tilt: -0.07 * k + shake * 0.2,
    squash: [1 + 0.06 * k, 1 - 0.08 * k],
    lift: 4 * k,
    nearLeg: Math.PI / 2 + 0.2 * k,
    farLeg: Math.PI / 2 - 0.22 * k,
    headTilt: -0.12 - 0.08 * k,
    tail: 0.3 * k,
    baton: held(paw, CEO_HELD, UP + LEAN + (angle - RELEASE_ANGLE) * 0.55, behind ? "behind" : "chest"),
    expression: k > 0.8 ? "vexed" : "focused",
  };
}

/** Follow-through: the arm keeps rising after the release, the body stretches. */
function follow(age: number): CeoPose {
  const k = smooth(age / 0.16);
  const angle = RELEASE_ANGLE - 1.35 * k;
  const base = ready(0.4, 0);
  const stretch = 1 + 0.07 * Math.exp(-age * 9) * Math.sin(Math.min(age, 0.4) * 30 + 1.2);
  return {
    ...base,
    farArm: armAt(FAR_SHOULDER, angle - 0.1, angle + 0.05),
    farPaw: "open",
    nearArm: armAt(NEAR_SHOULDER, -0.9, -1.1),
    nearPaw: "point",
    tilt: 0.05 * k,
    squash: [1 / Math.sqrt(stretch), stretch],
    headTilt: -0.2,
    baton: null,
    expression: age < 0.5 ? "focused" : "neutral",
  };
}

function reaction(state: SuggestionState, age: number): { readonly pose: CeoPose; readonly expression: CeoExpression } {
  const outcome = state.shot.outcome;
  if (outcome === OUTCOME_CLEAN) return { pose: { ...ceoPose("cheer", age * (state.lastPoints > 3 ? 1.3 : 1)), baton: null }, expression: "delighted" };
  if (outcome === OUTCOME_RIM) {
    const p = { ...ceoPose("point", age), baton: null };
    return { pose: { ...p, lift: -Math.abs(Math.sin(age * 9)) * 10 * Math.exp(-age * 3) }, expression: age < 0.2 ? "surprised" : "delighted" };
  }
  if (outcome === OUTCOME_TIMEOUT) return { pose: { ...ceoPose("wait", age), baton: null }, expression: "surprised" };
  return { pose: { ...ceoPose("sad", age), baton: null }, expression: age < 0.25 ? "surprised" : "vexed" };
}

export interface CeoFrame {
  readonly pose: CeoPose;
  readonly expression: CeoExpression;
  readonly place: CeoPlace;
}

/** Hop to the other side when the box changes side, while the lift carries it. */
function placeFor(state: SuggestionState, age: number): CeoPlace {
  const now = facingFor(coupleAt(state, state.throwIndex).boxX);
  if (state.phase !== PHASE_AIM || state.throwIndex === 0) return ceoPlace(now);
  const before = facingFor(coupleAt(state, state.throwIndex - 1).boxX);
  const k = age / HOP_S;
  if (before === now || k >= 1) return ceoPlace(now);
  const from = ceoPlace(before);
  const to = ceoPlace(now);
  const e = smooth(k);
  return { x: from.x + (to.x - from.x) * e, y: from.y, facing: k < 0.5 ? before : now, hop: -Math.sin(k * Math.PI) * 70 };
}

/** Pose of the CEO for this frame. `t` is display time in seconds. */
export function ceoFrame(state: SuggestionState, alpha: number, aim: AimPreview | null, t: number): CeoFrame {
  const age = phaseAge(state, alpha);
  const place = placeFor(state, age);
  if (state.phase === PHASE_AIM) {
    if (aim !== null) {
      const pose = windUp(t, aim.power / POWER_MAX);
      return { pose, expression: pose.expression, place };
    }
    const fresh = state.throwIndex === 0 ? 1 : smooth((age - 0.1) / 0.2);
    const grow = fresh < 1 ? fresh * (1 + 0.3 * Math.sin(fresh * Math.PI)) : 1;
    const pose = ready(t, CEO_HELD * grow);
    const late = state.tick - state.phaseTick > 200;
    const tapping = late ? { ...pose, nearLeg: Math.PI / 2 - Math.max(0, Math.sin(t * 9)) * 0.3 } : pose;
    return { pose: place.hop < 0 ? { ...tapping, nearLeg: 2.1, farLeg: 1.2, squash: [0.95, 1.08] } : tapping, expression: late ? "vexed" : "focused", place };
  }
  if (state.phase === PHASE_FLIGHT) {
    const pose = follow(age);
    return { pose, expression: pose.expression, place };
  }
  if (state.phase === PHASE_OVER) {
    const good = state.tally.score >= 40;
    return { pose: { ...ceoPose(good ? "cheer" : "sad", t), baton: null }, expression: good ? "delighted" : "vexed", place };
  }
  const r = reaction(state, age);
  return { pose: lerpCeoPose(follow(1), r.pose, smooth(age / 0.12)), expression: r.expression, place };
}

/** White smear along the arm's path in the frames right after the release. */
function drawWhip(ctx: Ctx, f: CeoFrame, age: number): void {
  if (age > 0.1) return;
  const fade = 1 - age / 0.1;
  const s = CEO_SCALE;
  const cx = f.place.x + f.place.facing * FAR_SHOULDER[0] * s;
  const cy = f.place.y + FAR_SHOULDER[1] * s;
  const r = (ARM + 26) * s;
  ctx.save();
  ctx.globalAlpha = 0.85 * fade;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 26 * s;
  ctx.beginPath();
  const a0 = RELEASE_ANGLE + 1.9;
  const a1 = RELEASE_ANGLE - 0.2;
  if (f.place.facing > 0) ctx.arc(cx, cy, r, a0, a1, true);
  else ctx.arc(cx, cy, r, Math.PI - a0, Math.PI - a1, false);
  ctx.stroke();
  ctx.restore();
}

/** Gold glow and orbiting sparks round the held baton, growing with the power of the drag. */
function drawCharge(ctx: Ctx, f: CeoFrame, charge: number, t: number): void {
  const b = f.pose.baton;
  if (charge <= 0.02 || b === null) return;
  const c = batonPoint("center", { x: b.x, y: b.y, angle: b.angle, length: b.length, pivot: b.pivot });
  const x = f.place.x + f.place.facing * c[0] * CEO_SCALE;
  const y = f.place.y + f.place.hop + c[1] * CEO_SCALE;
  const r = (50 + 90 * charge) * CEO_SCALE;
  const g = ctx.createRadialGradient(x, y, 4, x, y, r);
  g.addColorStop(0, `rgba(255,240,184,${0.75 * charge})`);
  g.addColorStop(0.5, `rgba(242,193,78,${0.35 * charge})`);
  g.addColorStop(1, "rgba(242,193,78,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  if (charge < 0.45) return;
  ctx.save();
  ctx.lineJoin = "round";
  for (let i = 0; i < 3; i++) {
    const a = t * 7 + (i * Math.PI * 2) / 3;
    const p = sparkle(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.3, 14 * charge, 0.2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.stroke(p);
    ctx.fillStyle = GOLD.light;
    ctx.fill(p);
  }
  ctx.restore();
}

/** Draws the CEO in art units. `wind` (notches) blows his tie and ears. */
export function drawCeoFrame(ctx: Ctx, f: CeoFrame, t: number, wind: number, sinceRelease: number | null, charge: number): void {
  const feet = f.place.y + 58 * CEO_SCALE;
  drawCharge(ctx, f, charge, t);
  groundShadow(ctx, f.place.x, feet, 70 * CEO_SCALE, 12 * CEO_SCALE, 0.24 * (1 + f.place.hop / 200));
  drawCeo(ctx, {
    x: f.place.x,
    y: f.place.y + f.place.hop,
    scale: CEO_SCALE,
    pose: f.pose,
    expression: f.expression,
    blink: blinkAt(t, 3),
    facing: f.place.facing,
    velocity: [-wind * 260 * f.place.facing, 0],
  });
  if (sinceRelease !== null) drawWhip(ctx, f, sinceRelease);
}
