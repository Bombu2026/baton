// CEO CAM: a broadcast inset in the sky where the CEO watches the relay live. He points the
// runners on, his eyes widen as the baton nears the line, he jumps on a clean handoff and
// sags when the baton hits the track. Screen-anchored, like a TV sports inset. Art units.

import {
  BRAND,
  CORAL,
  GOLD,
  INK,
  blinkAt,
  ceoPose,
  drawCeo,
  inked,
  label,
  lerpCeoPose,
  roundRect,
  sparkle,
  type CeoPose,
  type CeoPoseName,
  type Ctx,
} from "@baton/art";
import { passTheBatonGame as game, type PassState } from "./rules";
import { PASSES } from "./rules-content";
import { GRADE } from "./rules-scoring";

const X = 36;
const Y = 226;
const W = 330;
const H = 300;
const CEO_SCALE = 1.22;
const BLEND_IN = 5;
const BLEND_OUT = 10;
const REACTION_TICKS: Readonly<Record<number, number>> = {
  [GRADE.PERFECT]: 70,
  [GRADE.GOOD]: 50,
  [GRADE.EARLY]: 34,
  [GRADE.LATE]: 34,
  [GRADE.DROPPED]: 84,
};

export interface CeoView {
  readonly state: PassState;
  readonly t: number;
  /** Ticks since the last handoff ended. */
  readonly since: number;
  /** 0..1 approach tension. */
  readonly tension: number;
}

const gradeOfLast = (state: PassState): number => (state.pass > 0 ? (state.grades[state.pass - 1] ?? GRADE.NONE) : GRADE.NONE);

function reaction(state: PassState): CeoPoseName {
  if (game.isOver(state)) return state.pass >= PASSES && state.score > 0 ? "cheer" : "sad";
  const grade = gradeOfLast(state);
  if (grade === GRADE.PERFECT || grade === GRADE.GOOD) return "cheer";
  if (grade === GRADE.DROPPED) return "sad";
  return "idle";
}

function poseOf(v: CeoView): CeoPose {
  const watching = ceoPose("point", v.t);
  const base: CeoPose = { ...watching, baton: null, expression: v.tension > 0.72 ? "surprised" : "focused" };
  const window = game.isOver(v.state) ? Number.POSITIVE_INFINITY : (REACTION_TICKS[gradeOfLast(v.state)] ?? 0);
  if (!(v.since < window + BLEND_OUT)) return base;
  const react = ceoPose(reaction(v.state), v.t);
  const k = Math.max(0, Math.min(1, v.since / BLEND_IN, (window + BLEND_OUT - v.since) / BLEND_OUT));
  return { ...lerpCeoPose(base, react, k), baton: null, expression: k > 0.15 ? react.expression : base.expression };
}

function backdrop(ctx: Ctx, mood: number, t: number): void {
  const g = ctx.createLinearGradient(0, Y, 0, Y + H);
  g.addColorStop(0, mood < 0 ? "#cfd9e6" : "#d8f3e4");
  g.addColorStop(1, mood < 0 ? "#eef0f4" : "#fff4d6");
  ctx.fillStyle = g;
  ctx.fillRect(X, Y, W, H);
  ctx.fillStyle = mood < 0 ? "rgba(120,130,160,0.16)" : "rgba(90,234,152,0.18)";
  for (let k = -2; k < 8; k++) {
    ctx.beginPath();
    ctx.moveTo(X + k * 60 + ((t * 30) % 60), Y + H);
    ctx.lineTo(X + k * 60 + 30 + ((t * 30) % 60), Y + H);
    ctx.lineTo(X + k * 60 + 150 + ((t * 30) % 60), Y);
    ctx.lineTo(X + k * 60 + 120 + ((t * 30) % 60), Y);
    ctx.closePath();
    ctx.fill();
  }
}

function joy(ctx: Ctx, since: number): void {
  for (const [dx, dy, r, phase] of [[250, 70, 20, 0], [290, 150, 13, 1.7], [60, 120, 15, 3.1]] as const) {
    const s = r * (0.6 + 0.4 * Math.abs(Math.sin(since * 0.15 + phase)));
    const p = sparkle(X + dx, Y + dy, s);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.stroke(p);
    ctx.fillStyle = GOLD.light;
    ctx.fill(p);
  }
}

/** The inset: bezel, live picture, CEO, and the CEO CAM tab with a blinking REC dot. */
export function drawCeoCam(ctx: Ctx, v: CeoView): void {
  const pose = poseOf(v);
  const mood = pose.expression === "vexed" ? -1 : pose.expression === "delighted" ? 1 : 0;
  inked(ctx, roundRect(X + 8, Y + 12, W, H, 34), INK, 0);
  ctx.save();
  const screen = roundRect(X, Y, W, H, 30);
  ctx.clip(screen);
  backdrop(ctx, mood, v.t);
  drawCeo(ctx, { x: X + W * 0.5, y: Y + H - 40, scale: CEO_SCALE, pose, blink: blinkAt(v.t, 5) });
  if (mood > 0) joy(ctx, v.since);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  for (let y = Y; y < Y + H; y += 8) ctx.fillRect(X, y, W, 3);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 12;
  ctx.stroke(screen);
  ctx.strokeStyle = BRAND.forestLift;
  ctx.lineWidth = 4;
  ctx.stroke(roundRect(X + 8, Y + 8, W - 16, H - 16, 24));
  inked(ctx, roundRect(X + 18, Y + H - 30, 176, 50, 16), BRAND.forestRaised, 6);
  const on = Math.sin(v.t * 6) > -0.3;
  inked(ctx, roundRect(X + 34, Y + H - 15, 20, 20, 10), on ? CORAL.base : CORAL.deep, 4);
  label(ctx, "CEO CAM", X + 122, Y + H + 4, { size: 24, color: BRAND.mint, tracking: 3 });
  inked(ctx, roundRect(X + W - 92, Y + 22, 70, 34, 10), CORAL.base, 5);
  label(ctx, "LIVE", X + W - 57, Y + 47, { size: 20, color: "#ffffff", tracking: 2 });
}
