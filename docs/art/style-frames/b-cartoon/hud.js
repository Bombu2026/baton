// HUD: chunky plastic pills with an ink rim, a lit top and a dark lip; score in the middle.

import { INK, BRAND, GOLD, PANEL } from "./palette.js";
import { roundRect, inkText, ellipse, inked } from "./draw-kit.js";
import { goldSparkle, whiteSparkle } from "./effects.js";

/** Raised pill. @param {CanvasRenderingContext2D} ctx */
function pill(ctx, x, y, w, h) {
  const r = h / 2;
  inked(ctx, roundRect(x, y + 8, w, h, r), INK, 0);
  const body = roundRect(x, y, w, h, r);
  ctx.fillStyle = BRAND.forestRaised;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = "#24503f";
  ctx.fill(roundRect(x + 10, y + 6, w - 20, h * 0.36, h * 0.18));
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.stroke(body);
}

function wallIcon(ctx, x, y) {
  for (const dx of [-14, 14]) {
    inked(ctx, roundRect(x + dx - 9, y - 30, 18, 22, 4), PANEL.base, 4);
    inked(ctx, roundRect(x + dx - 9, y + 8, 18, 22, 4), PANEL.base, 4);
    inked(ctx, roundRect(x + dx - 12, y - 12, 24, 8, 4), GOLD.base, 3);
    inked(ctx, roundRect(x + dx - 12, y + 4, 24, 8, 4), GOLD.base, 3);
  }
}

function stopwatch(ctx, x, y, frac) {
  inked(ctx, roundRect(x - 7, y - 34, 14, 10, 3), GOLD.base, 4);
  inked(ctx, ellipse(x, y, 26, 26), "#ffffff", 5);
  ctx.fillStyle = GOLD.base;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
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

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ score: number, passes: number, total: number, timeLeft: number, timeTotal: number }} s
 */
export function drawHud(ctx, s) {
  pill(ctx, 34, 70, 280, 92);
  wallIcon(ctx, 92, 116);
  inkText(ctx, { text: `${s.passes}/${s.total}`, x: 140, y: 136, size: 50, fill: BRAND.cream, line: 0, align: "left" });

  pill(ctx, 766, 70, 280, 92);
  stopwatch(ctx, 822, 120, s.timeLeft / s.timeTotal);
  inkText(ctx, { text: `${s.timeLeft}s`, x: 870, y: 136, size: 50, fill: BRAND.cream, line: 0, align: "left" });

  inkText(ctx, { text: "SCORE", x: 540, y: 58, size: 24, fill: BRAND.mint, line: 0, tracking: 5 });
  const g = ctx.createLinearGradient(0, 70, 0, 160);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  inkText(ctx, { text: String(s.score), x: 540, y: 158, size: 104, fill: g, line: 16, drop: 8 });
}

/**
 * Run progress in the bottom band: one notch per partition.
 * @param {CanvasRenderingContext2D} ctx @param {number} passes @param {number} total @param {number} y
 */
export function drawProgress(ctx, passes, total, y) {
  const x0 = 196;
  const x1 = 884;
  const h = 30;
  inked(ctx, roundRect(x0, y - h / 2 + 6, x1 - x0, h, h / 2), INK, 0);
  const track = roundRect(x0, y - h / 2, x1 - x0, h, h / 2);
  ctx.fillStyle = BRAND.forestRaised;
  ctx.fill(track);
  const fx = x0 + ((x1 - x0) * passes) / total;
  ctx.save();
  ctx.clip(track);
  const g = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  g.addColorStop(0, BRAND.mintBright);
  g.addColorStop(1, BRAND.baton);
  ctx.fillStyle = g;
  ctx.fillRect(x0, y - h / 2, fx - x0, h);
  ctx.fillStyle = "rgba(10,28,21,0.35)";
  for (let i = 1; i < total; i++) ctx.fillRect(x0 + ((x1 - x0) * i) / total - 1.5, y - 6, 3, 12);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke(track);
  goldSparkle(ctx, fx, y, 26);
  ctx.fillStyle = BRAND.mint;
  ctx.font = "800 20px Manrope, sans-serif";
  ctx.letterSpacing = "2px";
  ctx.textAlign = "left";
  ctx.fillText("MAILROOM", 22, y + 7);
  ctx.textAlign = "right";
  ctx.fillText("BOARDROOM", 1058, y + 7);
}

/**
 * Score pop: "+15" and a ribbon. `age` in seconds since it appeared.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, text: string, sub: string, age: number }} p
 */
export function drawPopup(ctx, p) {
  const pop = 1 + 0.18 * Math.exp(-p.age * 10) * Math.cos(p.age * 30);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-0.08);
  ctx.scale(pop * 0.8, pop * 0.8);

  ctx.save();
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.fillStyle = i % 2 ? "rgba(242,193,78,0.55)" : "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(Math.cos(a - 0.12) * 170, -20 + Math.sin(a - 0.12) * 120);
    ctx.lineTo(Math.cos(a + 0.12) * 170, -20 + Math.sin(a + 0.12) * 120);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const g = ctx.createLinearGradient(0, -90, 0, 0);
  g.addColorStop(0, "#fff3c0");
  g.addColorStop(0.55, GOLD.base);
  g.addColorStop(1, "#e59a2a");
  inkText(ctx, { text: p.text, x: 0, y: 0, size: 112, fill: g, line: 18, drop: 9 });

  const rib = new Path2D();
  rib.moveTo(-130, 18);
  rib.lineTo(130, 18);
  rib.lineTo(116, 42);
  rib.lineTo(130, 66);
  rib.lineTo(-130, 66);
  rib.lineTo(-116, 42);
  rib.closePath();
  ctx.fillStyle = INK;
  ctx.save();
  ctx.translate(0, 6);
  ctx.fill(rib);
  ctx.restore();
  inked(ctx, rib, BRAND.baton, 6);
  inkText(ctx, { text: p.sub, x: 0, y: 54, size: 30, fill: BRAND.forest, line: 0, tracking: 3 });

  goldSparkle(ctx, -128, -70, 22);
  goldSparkle(ctx, 120, -96, 16);
  whiteSparkle(ctx, 150, -30, 12);
  whiteSparkle(ctx, -150, 0, 9);
  ctx.restore();
}

