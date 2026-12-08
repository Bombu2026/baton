// Character sheet: the CEO alone, three poses (flight, boost, crash).

import { BRAND, INK, PANEL, FRAME, GOLD } from "./palette.js";
import { drawCeo, drawDizzyStars, drawImpact, POSES } from "./ceo.js";
import { inkText, ellipse, roundRect, toon } from "./draw-kit.js";
import { boostFx } from "./effects.js";

export const SHEET_W = 2160;
export const SHEET_H = 1350;
const SCALE = 1.65;
const GROUND = 1170;

/** A slice of partition for the crash pose to hit. */
function partitionSlice(ctx, x, y0, y1) {
  const face = new Path2D();
  face.rect(x, y0, 130, y1 - y0);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 20;
  ctx.stroke(face);
  toon(ctx, face, { ramp: PANEL, shade: [16, 0], deep: [6, 0], light: [-8, 0] });
  ctx.strokeStyle = FRAME.base;
  ctx.lineWidth = 14;
  ctx.strokeRect(x, y0, 130, y1 - y0);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 7, y0 + 7, 116, y1 - y0 - 14);
  const bump = roundRect(x - 12, y1 - 18, 154, 36, 18);
  ctx.lineWidth = 12;
  ctx.stroke(bump);
  toon(ctx, bump, { ramp: GOLD, shade: [0, 9], deep: [0, 4], light: [0, 6] });
  ctx.lineWidth = 6;
  ctx.stroke(bump);
}

/** @param {CanvasRenderingContext2D} ctx */
export function drawCharacterSheet(ctx) {
  const bg = ctx.createLinearGradient(0, 0, 0, SHEET_H);
  bg.addColorStop(0, "#fffaf0");
  bg.addColorStop(1, "#f3e4c4");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SHEET_W, SHEET_H);
  ctx.strokeStyle = "rgba(196,160,98,0.25)";
  ctx.lineWidth = 3;
  for (const x of [720, 1440]) {
    ctx.beginPath();
    ctx.moveTo(x, 200);
    ctx.lineTo(x, SHEET_H - 60);
    ctx.stroke();
  }

  const slots = [
    { x: 380, y: 850, pose: POSES.fly(0), label: "FLIGHT" },
    { x: 1080, y: 840, pose: POSES.boost(0.02), label: "BOOST" },
    { x: 1740, y: 880, pose: POSES.crash(), label: "CRASH" },
  ];
  partitionSlice(ctx, 1866, 200, 1080);
  for (const s of slots) {
    ctx.fillStyle = "rgba(120,86,40,0.16)";
    ctx.fill(ellipse(s.x, GROUND, 200, 26));
  }
  boostFx(ctx, 1090, 1010, 1.5);
  for (const s of slots) drawCeo(ctx, { x: s.x, y: s.y, scale: SCALE, pose: s.pose });
  drawImpact(ctx, 1860, 662, 92);
  drawDizzyStars(ctx, 1680, 500, 0.9, 1.5);
  for (const s of slots) {
    inkText(ctx, { text: s.label, x: s.x, y: 1270, size: 54, fill: BRAND.cream, line: 12, drop: 6, tracking: 5 });
  }

  inkText(ctx, { text: "BATON CORP. CEO", x: 70, y: 110, size: 72, fill: BRAND.gold, line: 15, drop: 8, align: "left" });
  ctx.fillStyle = INK;
  ctx.font = "700 30px Manrope, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Direction B, cartoon généreux. Canvas 2D, no bitmaps, one posable rig.", 74, 160);
}
