// Start and end cards: the game title, its single gesture, "TAP TO START", and results.

import { BRAND, CORAL, FRAME, FUR_CREAM, GOLD, INK, PANEL } from "../palette";
import { clamp, easeOutBack } from "../geom";
import { capsule, ellipse, inked, inkText, label, roundRect, sparkle, tone, toon, type Ctx } from "../kit";
import { FONT_TEXT } from "../fonts";

export type Gesture = "tap" | "swipe-up" | "swipe-side" | "drag";

const CARD_W = 860;

/** Largest font size, up to `size`, at which `text` fits in `max` units. */
function fitSize(ctx: Ctx, text: string, size: number, max: number, tracking: number): number {
  ctx.save();
  ctx.font = `800 ${size}px Manrope, sans-serif`;
  const w = ctx.measureText(text).width + tracking * text.length;
  ctx.restore();
  return w > max ? Math.floor((size * max) / w) : size;
}

function dim(ctx: Ctx, width: number, height: number, alpha: number): void {
  ctx.fillStyle = `rgba(10,28,21,${alpha})`;
  ctx.fillRect(0, 0, width, height);
}

function card(ctx: Ctx, cx: number, top: number, h: number): void {
  const x = cx - CARD_W / 2;
  inked(ctx, roundRect(x + 10, top + 16, CARD_W, h, 40), INK, 0);
  const body = roundRect(x, top, CARD_W, h, 40);
  ctx.fillStyle = FRAME.base;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = FRAME.light;
  ctx.fillRect(x, top, CARD_W, 18);
  ctx.fillStyle = FRAME.shade;
  ctx.fillRect(x, top + h - 22, CARD_W, 22);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.stroke(body);
}

/** Cartoon pointing hand (a white glove), fingertip at (x, y). */
export function drawPointerHand(ctx: Ctx, x: number, y: number, scale = 1, press = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale * (1 - press * 0.08));
  ctx.rotate(-0.25);
  const parts = [
    capsule(0, 0, 0, 70, 17),
    capsule(26, 50, 26, 96, 16),
    capsule(50, 58, 50, 100, 15),
    capsule(72, 66, 70, 104, 14),
    ellipse(34, 112, 50, 40),
    capsule(-6, 96, -34, 72, 15),
  ];
  ctx.lineJoin = "round";
  for (const p of parts) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 12;
    ctx.stroke(p);
  }
  for (const p of parts) toon(ctx, p, tone(FUR_CREAM, 6));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (const [x0, y0, x1, y1] of [[14, 76, 14, 96], [38, 82, 38, 100], [62, 90, 62, 104]] as const) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  inked(ctx, roundRect(0, 140, 70, 26, 8), PANEL.base, 6);
  ctx.restore();
}

/** The gesture, animated by t: ripples for a tap, a dotted arc for a swipe. */
export function drawGesture(ctx: Ctx, gesture: Gesture, x: number, y: number, t: number, scale = 1): void {
  const cycle = (t % 1.4) / 1.4;
  ctx.save();
  ctx.lineCap = "round";
  if (gesture === "tap") {
    for (let k = 0; k < 2; k++) {
      const r = ((cycle + k * 0.5) % 1) * 90 * scale;
      ctx.strokeStyle = `rgba(90,234,152,${1 - r / (90 * scale)})`;
      ctx.lineWidth = 8 * scale;
      ctx.stroke(ellipse(x, y, r + 10, (r + 10) * 0.7));
    }
    drawPointerHand(ctx, x, y + (cycle < 0.2 ? 0 : 8) * scale, scale, cycle < 0.2 ? 1 : 0);
  } else {
    const dx = gesture === "swipe-side" ? 1 : gesture === "drag" ? 0.6 : 0;
    const dy = gesture === "swipe-side" ? 0 : -1;
    const len = 220 * scale;
    ctx.strokeStyle = "rgba(90,234,152,0.9)";
    ctx.lineWidth = 10 * scale;
    ctx.setLineDash([2, 22 * scale]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + dx * len * 0.3 + (gesture === "drag" ? 0 : 30 * scale), y + dy * len * 0.6, x + dx * len, y + dy * len);
    ctx.stroke();
    ctx.setLineDash([]);
    const head = new Path2D();
    const hx = x + dx * len;
    const hy = y + dy * len;
    const a = Math.atan2(dy, dx);
    head.moveTo(hx + Math.cos(a) * 30 * scale, hy + Math.sin(a) * 30 * scale);
    head.lineTo(hx + Math.cos(a + 2.4) * 26 * scale, hy + Math.sin(a + 2.4) * 26 * scale);
    head.lineTo(hx + Math.cos(a - 2.4) * 26 * scale, hy + Math.sin(a - 2.4) * 26 * scale);
    head.closePath();
    inked(ctx, head, BRAND.baton, 6 * scale);
    const k = clamp(cycle / 0.7, 0, 1);
    drawPointerHand(ctx, x + dx * len * k, y + dy * len * k, scale, k < 0.1 ? 1 : 0);
  }
  ctx.restore();
}

export interface StartCardOptions {
  readonly width: number;
  readonly height: number;
  readonly title: string;
  readonly gesture: Gesture;
  /** One or two short lines under the gesture. */
  readonly lines: readonly string[];
  readonly t: number;
  /** Button text. */
  readonly cta?: string;
}

/** Title, gesture and a pulsing "TAP TO START". Centre of the frame. */
export function drawStartCard(ctx: Ctx, o: StartCardOptions): void {
  dim(ctx, o.width, o.height, 0.5);
  const cx = o.width / 2;
  const h = 900;
  const top = o.height / 2 - h / 2;
  const intro = easeOutBack(clamp(o.t / 0.35, 0, 1), 1.6);
  ctx.save();
  ctx.translate(cx, o.height / 2);
  ctx.scale(intro, intro);
  ctx.translate(-cx, -o.height / 2);
  card(ctx, cx, top, h);
  const g = ctx.createLinearGradient(0, top + 60, 0, top + 170);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  const titleSize = fitSize(ctx, o.title.toUpperCase(), 84, CARD_W - 110, 2);
  inkText(ctx, { text: o.title.toUpperCase(), x: cx, y: top + 160, size: titleSize, fill: g, line: titleSize * 0.19, drop: 8, tracking: 2 });
  inked(ctx, roundRect(cx - 300, top + 210, 600, 330, 30), BRAND.forestDeep, 7);
  drawGesture(ctx, o.gesture, cx - (o.gesture === "swipe-side" ? 110 : 0), top + (o.gesture === "tap" ? 330 : 470), o.t, 1);
  o.lines.slice(0, 2).forEach((line, i) => label(ctx, line, cx, top + 610 + i * 52, { size: 38, color: INK, weight: 600, font: FONT_TEXT }));
  const pulse = 1 + Math.sin(o.t * 5) * 0.04;
  ctx.save();
  ctx.translate(cx, top + 780);
  ctx.scale(pulse, pulse);
  inked(ctx, roundRect(-260, -52 + 10, 520, 104, 52), INK, 0);
  const btn = roundRect(-260, -52, 520, 104, 52);
  ctx.fillStyle = BRAND.baton;
  ctx.fill(btn);
  ctx.save();
  ctx.clip(btn);
  ctx.fillStyle = BRAND.mintBright;
  ctx.fillRect(-260, -52, 520, 30);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.stroke(btn);
  inkText(ctx, { text: o.cta ?? "TAP TO START", x: 0, y: 16, size: 46, fill: BRAND.forest, line: 0, tracking: 3 });
  ctx.restore();
  ctx.restore();
}

export interface EndCardOptions {
  readonly width: number;
  readonly height: number;
  readonly title: string;
  readonly score: number;
  readonly best?: number;
  /** Up to four label / value rows. */
  readonly stats: readonly (readonly [string, string])[];
  /** Badge over the score, e.g. "NEW BEST" or "TOP 10". */
  readonly badge?: string;
  readonly t: number;
  readonly cta?: string;
}

/** Results: score counting up, stats, a badge and the replay button. */
export function drawEndCard(ctx: Ctx, o: EndCardOptions): void {
  dim(ctx, o.width, o.height, 0.55);
  const cx = o.width / 2;
  const h = 1060;
  const top = o.height / 2 - h / 2;
  const intro = easeOutBack(clamp(o.t / 0.35, 0, 1), 1.6);
  ctx.save();
  ctx.translate(cx, o.height / 2);
  ctx.scale(intro, intro);
  ctx.translate(-cx, -o.height / 2);
  card(ctx, cx, top, h);
  const titleSize = fitSize(ctx, o.title.toUpperCase(), 64, CARD_W - 110, 3);
  inkText(ctx, { text: o.title.toUpperCase(), x: cx, y: top + 120, size: titleSize, fill: BRAND.cream, line: titleSize * 0.2, drop: 6, tracking: 3 });
  inked(ctx, roundRect(cx - 330, top + 170, 660, 260, 30), BRAND.forestDeep, 7);
  label(ctx, "SCORE", cx, top + 228, { size: 30, color: BRAND.mint, tracking: 5 });
  const shown = Math.round(o.score * clamp((o.t - 0.2) / 0.8, 0, 1));
  const g = ctx.createLinearGradient(0, top + 260, 0, top + 380);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  inkText(ctx, { text: String(shown), x: cx, y: top + 380, size: 140, fill: g, line: 18, drop: 9 });
  if (o.badge) {
    ctx.save();
    ctx.translate(cx + 270, top + 180);
    ctx.rotate(0.18);
    inked(ctx, roundRect(-110, -34, 220, 68, 20), CORAL.base, 7);
    inkText(ctx, { text: o.badge, x: 0, y: 12, size: 30, fill: "#ffffff", line: 0, tracking: 2 });
    ctx.restore();
    for (const [x, y, r] of [[cx - 300, top + 200, 26], [cx + 330, top + 400, 18]] as const) {
      const p = sparkle(x, y, r);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.stroke(p);
      ctx.fillStyle = GOLD.light;
      ctx.fill(p);
    }
  }
  const rows = o.best !== undefined ? [...o.stats, ["BEST TODAY", String(o.best)] as const] : o.stats;
  rows.slice(0, 4).forEach(([k, v], i) => {
    const y = top + 500 + i * 84;
    inked(ctx, roundRect(cx - 330, y, 660, 68, 18), i % 2 ? FRAME.shade : FRAME.light, 5);
    label(ctx, k, cx - 300, y + 46, { size: 32, color: INK, align: "left", weight: 700, font: FONT_TEXT });
    label(ctx, v, cx + 300, y + 47, { size: 38, color: PANEL.deep, align: "right" });
  });
  inked(ctx, roundRect(cx - 260, top + h - 150 + 10, 520, 104, 52), INK, 0);
  inked(ctx, roundRect(cx - 260, top + h - 150, 520, 104, 52), BRAND.baton, 8);
  inkText(ctx, { text: o.cta ?? "PLAY AGAIN", x: cx, y: top + h - 82, size: 46, fill: BRAND.forest, line: 0, tracking: 3 });
  ctx.restore();
}
