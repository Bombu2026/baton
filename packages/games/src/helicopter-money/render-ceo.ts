// The CEO in the duct: the art kit's shiba, posed from the flight (hover, tap boost, fall, crash),
// squashed and stretched on each tap, with the baton spun flat above his head as a rotor.

import { blinkAt, ceoPose, drawBatonLying, drawBatonSpin, drawCeo, drawDizzyStars, groundShadow, lerpCeoPose, type CeoExpression, type CeoPose, type Ctx } from "@baton/art";

/**
 * Figure units to art units. The CEO and his rotor are drawn large so the baton reads at a glance.
 * The rules' box (28 px) is smaller on purpose and sits on his chest and lower head: paws, legs,
 * tail and rotor tips may brush a partition without a crash, in the player's favour.
 */
export const CEO_SCALE = 0.78;
/** Figure-space height of the box centre: the rules' y lands here. */
const ANCHOR_Y = -62;
const TICK_S = 1 / 60;
const FLIGHT_SPEED_ART = 360;

export type CeoMode = "fly" | "crash";

export interface CeoLook {
  /** Centre of the rules' box, art units. */
  readonly x: number;
  readonly y: number;
  /** Idle clock in seconds (legs, tie, blink). */
  readonly t: number;
  /** Ticks since the last tap. */
  readonly tapAge: number;
  /** Vertical speed, logical pixels per tick. */
  readonly vy: number;
  readonly expression: CeoExpression;
  readonly rotorAngle: number;
  readonly rotorBlur: number;
  readonly mode: CeoMode;
  /** Extra roll on top of the speed tilt, radians. */
  readonly roll?: number;
  /** Extra squash from an impact: below 1 flattens. */
  readonly impact?: number;
  readonly dizzy?: boolean;
}

/** 0..1: how much of the boost pose a tap shows, ticks after the tap. */
export function boostWeight(tapAge: number): number {
  if (!(tapAge >= 0) || tapAge > 22) return 0;
  if (tapAge < 2) return tapAge / 2;
  if (tapAge < 8) return 1;
  return 1 - (tapAge - 8) / 14;
}

// Damped spring released compressed: one frame of squash, then the stretch of the climb.
export function tapStretch(tapAge: number): number {
  if (!(tapAge >= 0) || tapAge > 40) return 0;
  const t = tapAge * TICK_S;
  const omega = 2 * Math.PI * 3.4;
  const zeta = 0.38;
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  const x0 = -0.13;
  const v0 = 7.5;
  const e = Math.exp(-zeta * omega * t);
  return e * (x0 * Math.cos(wd * t) + ((v0 + zeta * omega * x0) / wd) * Math.sin(wd * t));
}

/** The spin angle eased so the blade lingers side-on, where its white, mint and handle read best. */
export const favoredAngle = (a: number): number => a - 0.32 * Math.sin(2 * a);

/** The baton once it left his paw in a crash, art units. */
export interface ThrownBaton {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  /** Radians per second, for the motion arcs. */
  readonly spin: number;
  readonly lying: boolean;
}

/** The rotor once thrown: the same baton, at the CEO's scale. */
const THROWN_LENGTH = 180;

export function drawThrownBaton(ctx: Ctx, b: ThrownBaton): void {
  if (b.lying) drawBatonLying(ctx, { x: b.x, y: b.y, length: THROWN_LENGTH, facing: 1 });
  else drawBatonSpin(ctx, { x: b.x, y: b.y, angle: b.angle, length: THROWN_LENGTH, pivot: "center", spin: b.spin });
}

function poseOf(look: CeoLook): CeoPose {
  if (look.mode === "crash") return { ...ceoPose("crash", look.t), baton: null };
  const fly = ceoPose("fly", look.t);
  const w = boostWeight(look.tapAge);
  const pose = w > 0 ? lerpCeoPose(fly, ceoPose("boost", look.t), w) : fly;
  const baton = pose.baton;
  if (baton === null) return pose;
  // The raised arm in front of the head, so the fist and the ribbed handle above it stay in sight.
  return { ...pose, nearLayer: "top", baton: { ...baton, angle: favoredAngle(look.rotorAngle), blur: look.rotorBlur } };
}

/** Soft shadow on the duct floor, smaller and fainter the higher he flies. */
export function drawCeoShadow(ctx: Ctx, x: number, y: number, floor: number): void {
  const h = Math.max(0, floor - y);
  const k = Math.max(0.25, 1 - h / 1500);
  groundShadow(ctx, x - 10, floor - 30, 95 * k, 20 * k, 0.2 * k);
}

/** Wind streaks trailing behind him, longer right after a tap. */
export function drawSpeedStreaks(ctx: Ctx, x: number, y: number, t: number, boost: number): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = "#ffffff";
  for (let i = 0; i < 4; i++) {
    const cycle = (t * 2.2 + i * 0.37) % 1;
    const len = (90 + 70 * boost) * (1 - cycle * 0.4);
    const sx = x - 120 - cycle * 260;
    const sy = y - 80 + i * 52 + Math.sin(i * 2.1) * 10;
    ctx.globalAlpha = (0.55 + 0.35 * boost) * Math.sin(cycle * Math.PI);
    ctx.lineWidth = 7 - i;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - len, sy);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawHeliCeo(ctx: Ctx, look: CeoLook): void {
  const pose = poseOf(look);
  const s = look.mode === "fly" ? tapStretch(look.tapAge) : 0;
  const impact = look.impact ?? 1;
  const sy = (1 + s) * impact;
  const sx = (1 - s * 0.55) / Math.sqrt(impact);
  const speedTilt = look.mode === "fly" ? Math.max(-0.12, Math.min(0.3, look.vy * 0.025)) : 0;
  const vy = (look.vy * 60 * 3) / CEO_SCALE;
  ctx.save();
  ctx.translate(look.x, look.y);
  ctx.rotate(speedTilt + (look.roll ?? 0));
  ctx.scale(sx, sy);
  drawCeo(ctx, {
    x: 0,
    y: -ANCHOR_Y * CEO_SCALE,
    scale: CEO_SCALE,
    pose,
    expression: look.expression,
    blink: look.expression === "neutral" ? blinkAt(look.t, 3) : 0,
    velocity: [look.mode === "fly" ? FLIGHT_SPEED_ART / CEO_SCALE : 0, vy],
  });
  if (look.dizzy === true) drawDizzyStars(ctx, 10 * CEO_SCALE, (-175 - ANCHOR_Y) * CEO_SCALE, look.t, CEO_SCALE * 0.9);
  ctx.restore();
}
