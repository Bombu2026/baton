// HUD chips: chunky plastic pills with an ink rim, a lit top and a dark lip.
// Art units (1080 wide); sizes chosen to stay legible on a phone held in one hand.

import { BRAND, CORAL, GOLD, INK, PANEL } from "../palette";
import { clamp } from "../geom";
import { ellipse, inked, inkText, roundRect, sparkle, type Ctx } from "../kit";
import { drawBaton } from "../baton";

/** Raised pill body. */
export function drawPill(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const r = h / 2;
  inked(ctx, roundRect(x, y + 8, w, h, r), INK, 0);
  const body = roundRect(x, y, w, h, r);
  ctx.fillStyle = BRAND.forestRaised;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = BRAND.forestLift;
  ctx.fill(roundRect(x + 10, y + 6, w - 20, h * 0.36, h * 0.18));
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.stroke(body);
}

export type HudIcon = "timer" | "walls" | "baton" | "target" | "rows" | "coin";

function wallIcon(ctx: Ctx, x: number, y: number): void {
  for (const dx of [-14, 14]) {
    inked(ctx, roundRect(x + dx - 9, y - 30, 18, 22, 4), PANEL.base, 4);
    inked(ctx, roundRect(x + dx - 9, y + 8, 18, 22, 4), PANEL.base, 4);
    inked(ctx, roundRect(x + dx - 12, y - 12, 24, 8, 4), GOLD.base, 3);
    inked(ctx, roundRect(x + dx - 12, y + 4, 24, 8, 4), GOLD.base, 3);
  }
}

function stopwatch(ctx: Ctx, x: number, y: number, frac: number): void {
  inked(ctx, roundRect(x - 7, y - 34, 14, 10, 3), GOLD.base, 4);
  inked(ctx, ellipse(x, y, 26, 26), "#ffffff", 5);
  ctx.fillStyle = frac < 0.2 ? CORAL.base : GOLD.base;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(frac, 0, 1));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 16);
  ctx.stroke();
  inked(ctx, ellipse(x, y, 4, 4), INK, 0);
}

function target(ctx: Ctx, x: number, y: number): void {
  inked(ctx, ellipse(x, y, 26, 26), CORAL.base, 4);
  inked(ctx, ellipse(x, y, 17, 17), "#ffffff", 3);
  inked(ctx, ellipse(x, y, 8, 8), CORAL.base, 3);
}

function rows(ctx: Ctx, x: number, y: number): void {
  for (let k = 0; k < 3; k++) inked(ctx, roundRect(x - 26, y - 24 + k * 17, 52, 13, 4), k === 1 ? BRAND.baton : "#ffffff", 3);
}

function coin(ctx: Ctx, x: number, y: number): void {
  inked(ctx, ellipse(x, y, 24, 24), GOLD.base, 5);
  inked(ctx, ellipse(x, y, 14, 14), GOLD.shade, 0);
  inkText(ctx, { text: "B", x, y: y + 8, size: 22, fill: GOLD.light, line: 0 });
}

export function drawHudIcon(ctx: Ctx, icon: HudIcon, x: number, y: number, frac = 1): void {
  switch (icon) {
    case "timer":
      stopwatch(ctx, x, y, frac);
      break;
    case "walls":
      wallIcon(ctx, x, y);
      break;
    case "baton":
      drawBaton(ctx, { x, y, angle: -0.9, length: 64, line: 3.4 });
      break;
    case "target":
      target(ctx, x, y);
      break;
    case "rows":
      rows(ctx, x, y);
      break;
    case "coin":
      coin(ctx, x, y);
      break;
  }
}

export interface StatPillOptions {
  readonly x: number;
  readonly y: number;
  readonly w?: number;
  readonly h?: number;
  readonly icon: HudIcon;
  readonly text: string;
  /** Fill of the timer dial, 0..1. */
  readonly frac?: number;
  /** Turns the text coral (time running out, a miss). */
  readonly alert?: boolean;
}

/** Icon and a number on a raised pill, e.g. "8/48" or "61s". (x, y) is the top-left. */
export function drawStatPill(ctx: Ctx, o: StatPillOptions): void {
  const w = o.w ?? 280;
  const h = o.h ?? 92;
  drawPill(ctx, o.x, o.y, w, h);
  drawHudIcon(ctx, o.icon, o.x + 58, o.y + h / 2, o.frac ?? 1);
  inkText(ctx, { text: o.text, x: o.x + 106, y: o.y + h / 2 + 18, size: 50, fill: o.alert ? CORAL.light : BRAND.cream, line: 0, align: "left" });
}

export interface ScoreOptions {
  /** Centre of the number's baseline. */
  readonly x: number;
  readonly y: number;
  readonly value: number;
  readonly label?: string;
  /** 0..1 pop after a gain. */
  readonly pop?: number;
}

/** Big gold score with a small caption above it. */
export function drawScore(ctx: Ctx, o: ScoreOptions): void {
  inkText(ctx, { text: o.label ?? "SCORE", x: o.x, y: o.y - 100, size: 24, fill: BRAND.mint, line: 0, tracking: 5 });
  const pop = 1 + 0.16 * clamp(o.pop ?? 0, 0, 1);
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.scale(pop, pop);
  const g = ctx.createLinearGradient(0, -88, 0, 0);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  inkText(ctx, { text: String(o.value), x: 0, y: 0, size: 104, fill: g, line: 16, drop: 8 });
  ctx.restore();
}

export interface ProgressOptions {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly value: number;
  readonly total: number;
  readonly left?: string;
  readonly right?: string;
  /** One notch per step when the total is small enough. */
  readonly notches?: boolean;
}

/** Progress track with a gold sparkle at the head. (x, y) is the left end of the centre line. */
export function drawProgress(ctx: Ctx, o: ProgressOptions): void {
  const h = 30;
  const x0 = o.x;
  const x1 = o.x + o.w;
  const y = o.y;
  inked(ctx, roundRect(x0, y - h / 2 + 6, x1 - x0, h, h / 2), INK, 0);
  const track = roundRect(x0, y - h / 2, x1 - x0, h, h / 2);
  ctx.fillStyle = BRAND.forestRaised;
  ctx.fill(track);
  const k = o.total > 0 ? clamp(o.value / o.total, 0, 1) : 0;
  const fx = x0 + (x1 - x0) * k;
  ctx.save();
  ctx.clip(track);
  const g = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  g.addColorStop(0, BRAND.mintBright);
  g.addColorStop(1, BRAND.baton);
  ctx.fillStyle = g;
  ctx.fillRect(x0, y - h / 2, fx - x0, h);
  if (o.notches !== false && o.total <= 60) {
    ctx.fillStyle = "rgba(10,28,21,0.35)";
    for (let i = 1; i < o.total; i++) ctx.fillRect(x0 + ((x1 - x0) * i) / o.total - 1.5, y - 6, 3, 12);
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke(track);
  const star = sparkle(fx, y, 26);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  ctx.stroke(star);
  ctx.fillStyle = GOLD.light;
  ctx.fill(star);
  if (o.left) inkText(ctx, { text: o.left, x: x0 - 22, y: y + 8, size: 22, fill: BRAND.mint, line: 0, align: "right", tracking: 2 });
  if (o.right) inkText(ctx, { text: o.right, x: x1 + 22, y: y + 8, size: 22, fill: BRAND.mint, line: 0, align: "left", tracking: 2 });
}

/** Dark band behind the HUD, with the diagonal building pattern of the duct frame. */
export function drawHudBand(ctx: Ctx, y0: number, y1: number, width = 1080): void {
  ctx.fillStyle = BRAND.forestDeep;
  ctx.fillRect(0, y0, width, y1 - y0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y0, width, y1 - y0);
  ctx.clip();
  ctx.strokeStyle = BRAND.forestRaised;
  ctx.lineWidth = 10;
  for (let x = -200; x < width + 200; x += 46) {
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x + (y1 - y0), y0);
    ctx.stroke();
  }
  ctx.restore();
}
