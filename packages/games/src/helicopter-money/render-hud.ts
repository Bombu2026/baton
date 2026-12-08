// HUD in art units (1080x1920), from the art kit's pills: gaps cleared, score, time left, the
// Mailroom-to-Boardroom track, the streak chip, the passage callout and the one-line invitation.

import {
  BRAND,
  CORAL,
  GOLD,
  burst,
  drawFloatingText,
  drawGesture,
  drawHudBand,
  drawPill,
  drawProgress,
  drawScore,
  drawStatPill,
  ellipse,
  inked,
  inkText,
  roundRect,
  type Ctx,
} from "@baton/art";
import { WALL_COUNT } from "./rules-world";

export const SCORE_AT = { x: 540, y: 158 } as const;
const PILL_W = 280;
const PILL_H = 92;

export interface TopHud {
  readonly passes: number;
  readonly score: number;
  readonly seconds: number;
  /** Time left, 0..1. */
  readonly frac: number;
  readonly hurry: boolean;
  /** 0..1 pops after a gain. */
  readonly scorePop: number;
  readonly passPop: number;
  readonly timePop: number;
}

function popped(ctx: Ctx, cx: number, cy: number, pop: number, paint: () => void): void {
  if (!(pop > 0.001)) {
    paint();
    return;
  }
  const k = 1 + 0.14 * pop;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  ctx.translate(-cx, -cy);
  paint();
  ctx.restore();
}

export function drawTopHud(ctx: Ctx, h: TopHud): void {
  popped(ctx, 34 + PILL_W / 2, 54 + PILL_H / 2, h.passPop, () => drawStatPill(ctx, { x: 34, y: 54, icon: "walls", text: `${h.passes}/${WALL_COUNT}` }));
  drawScore(ctx, { x: SCORE_AT.x, y: SCORE_AT.y, value: h.score, pop: h.scorePop });
  popped(ctx, 766 + PILL_W / 2, 54 + PILL_H / 2, h.timePop, () =>
    drawStatPill(ctx, { x: 766, y: 54, icon: "timer", text: `${h.seconds}s`, frac: h.frac, alert: h.hurry }),
  );
}

/** Progress along the duct, from the mailroom to the boardroom. `value` may be fractional. */
export function drawBottomHud(ctx: Ctx, value: number): void {
  drawProgress(ctx, { x: 196, y: 1854, w: 688, value, total: WALL_COUNT, left: "MAILROOM", right: "BOARDROOM" });
}

/** Streak of centred passages: a gold rosette pinned on the gaps pill. `age` in seconds since it last grew. */
export function drawStreak(ctx: Ctx, count: number, t: number, age: number): void {
  const grow = age < 0.3 ? 1 + 0.35 * Math.sin((age / 0.3) * Math.PI) : 1;
  const heat = Math.min(1, count / 10);
  ctx.save();
  ctx.translate(350, 50);
  ctx.scale(grow, grow);
  if (heat > 0.3) {
    ctx.fillStyle = `rgba(255,214,110,${0.3 * heat})`;
    ctx.fill(burst(0, 0, 58 + 4 * Math.sin(t * 9), 12, 0.62, -t));
  }
  inked(ctx, burst(0, 0, 44, 12, 0.84, t * 0.6), GOLD.shade, 6);
  inked(ctx, burst(0, 0, 36, 12, 0.88, t * 0.6), GOLD.base, 0);
  const g = ctx.createLinearGradient(0, -30, 0, 12);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  inkText(ctx, { text: `x${count}`, x: 0, y: 12, size: count >= 10 ? 30 : 36, fill: g, line: 8, drop: 3 });
  ctx.restore();
}

/** The dark bands above and below the duct, drawn again over the camera so a shake never shows an edge. */
export function drawBands(ctx: Ctx): void {
  drawHudBand(ctx, 0, 192);
  drawHudBand(ctx, 1776, 1920);
  for (const y of [192, 1776]) {
    inked(ctx, roundRect(-10, y - 9, 1100, 18, 0), "#fff8e8", 6);
    ctx.fillStyle = "#dcc290";
    for (let x = 30; x < 1080; x += 90) ctx.fill(ellipse(x, y, 4.5, 4.5));
  }
}

/** The passage callout floats above the CEO when there is room for it, else below. */
export const calloutAbove = (ceoY: number): boolean => ceoY > 600;

/** Height of the callout for the CEO's current height: it follows him and never covers him. */
export function calloutY(ceoY: number, above: boolean): number {
  return above ? ceoY - 250 : ceoY + 290;
}

/** "+15 CENTERED" or "+10" by the CEO after a passage. `age` in seconds. */
export function drawPassCallout(ctx: Ctx, x: number, y: number, centered: boolean, age: number): void {
  if (centered) drawFloatingText(ctx, { x, y, text: "+15", sub: "CENTERED", age, life: 1.05, tone: "gold", size: 92, burst: true });
  else drawFloatingText(ctx, { x, y, text: "+10", age, life: 0.8, tone: "cream", size: 76 });
}

/** The one-line invitation over the live scene. `k` 0..1 fades it in and out. */
export function drawInvite(ctx: Ctx, t: number, k: number, y: number): void {
  if (!(k > 0.01)) return;
  const w = 560;
  const h = 112;
  const breathe = 1 + Math.sin(t * 4) * 0.025;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, k * 1.4);
  ctx.translate(540, y);
  ctx.scale(breathe * (0.85 + 0.15 * k), breathe * (0.85 + 0.15 * k));
  drawPill(ctx, -w / 2, -h / 2, w, h);
  inkText(ctx, { text: "TAP TO FLY", x: 46, y: 20, size: 54, fill: BRAND.cream, line: 0, tracking: 3 });
  drawGesture(ctx, "tap", -186, -8, t, 0.5);
  ctx.restore();
}

/** Small coral tag for the last seconds, under the timer pill. */
export function drawHurryTag(ctx: Ctx, seconds: number, pulse: number): void {
  ctx.save();
  ctx.translate(906, 196);
  const k = 1 + 0.18 * pulse;
  ctx.scale(k, k);
  inkText(ctx, { text: seconds <= 3 ? "HURRY!" : "LAST SECONDS", x: 0, y: 12, size: 26, fill: CORAL.light, line: 7, tracking: 2 });
  ctx.restore();
}
