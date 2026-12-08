// Shared layout helpers for the gallery sheets.

import { BRAND, INK } from "../src/palette";
import { inkText, label, type Ctx } from "../src/kit";
import { FONT_TEXT } from "../src/fonts";

export interface Sheet {
  readonly w: number;
  readonly h: number;
  readonly draw: (ctx: CanvasRenderingContext2D) => void;
}

export function paper(ctx: Ctx, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#fffaf0");
  g.addColorStop(1, "#f3e4c4");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function title(ctx: Ctx, text: string, sub: string): void {
  inkText(ctx, { text, x: 60, y: 96, size: 64, fill: BRAND.gold, line: 13, drop: 7, align: "left" });
  label(ctx, sub, 64, 140, { size: 26, color: INK, weight: 600, align: "left", font: FONT_TEXT });
}

export function caption(ctx: Ctx, text: string, x: number, y: number, size = 22): void {
  label(ctx, text, x, y, { size, color: INK, weight: 800, tracking: 2 });
}

export function note(ctx: Ctx, text: string, x: number, y: number, size = 20, align: CanvasTextAlign = "left"): void {
  label(ctx, text, x, y, { size, color: "#3b4a43", weight: 500, align, font: FONT_TEXT });
}

export function divider(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  ctx.strokeStyle = "rgba(196,160,98,0.35)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

export function panel(ctx: Ctx, x: number, y: number, w: number, h: number, fill = "rgba(255,255,255,0.45)"): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(196,160,98,0.35)";
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** Dimension line with ticks and a label. */
export function dimension(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, text: string, off: number): void {
  const a = Math.atan2(y1 - y0, x1 - x0);
  const nx = -Math.sin(a) * off;
  const ny = Math.cos(a) * off;
  ctx.save();
  ctx.strokeStyle = "#1a7343";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.setLineDash([2, 7]);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 + nx, y0 + ny);
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 + nx, y1 + ny);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x0 + nx, y0 + ny);
  ctx.lineTo(x1 + nx, y1 + ny);
  ctx.stroke();
  const tick = (x: number, y: number): void => {
    ctx.beginPath();
    ctx.moveTo(x + nx - Math.cos(a + 0.8) * 10, y + ny - Math.sin(a + 0.8) * 10);
    ctx.lineTo(x + nx + Math.cos(a + 0.8) * 10, y + ny + Math.sin(a + 0.8) * 10);
    ctx.stroke();
  };
  tick(x0, y0);
  tick(x1, y1);
  ctx.translate((x0 + x1) / 2 + nx * 1.5, (y0 + y1) / 2 + ny * 1.5);
  let r = a;
  if (r > Math.PI / 2) r -= Math.PI;
  if (r < -Math.PI / 2) r += Math.PI;
  ctx.rotate(r);
  label(ctx, text, 0, 8, { size: 22, color: "#1a7343", weight: 800, tracking: 1 });
  ctx.restore();
}
