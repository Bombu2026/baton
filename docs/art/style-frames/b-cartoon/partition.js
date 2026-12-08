// Office partitions that bar the duct: felt panels with a cream trim,
// a gold bumper on each side of the passage, depth faces toward the vanishing point.

import { INK, PANEL, FRAME, GOLD, NOTE_GOLD, PAPER } from "./palette.js";
import { CEIL, FLOOR, VP, back } from "./world.js";
import { toon, roundRect, inked, ellipse } from "./draw-kit.js";

const LINE = 6;
const BUMPER_H = 36;
const BUMPER_OVER = 12;

function poly(pts) {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  p.closePath();
  return p;
}

/** Visible depth faces of a box spanning [x0, x1] x [y0, y1] on the front plane. */
function depthFaces(ctx, x0, x1, y0, y1) {
  const [bx0, by0] = back(x0, y0);
  const [bx1, by1] = back(x1, y1);
  ctx.lineJoin = "round";
  if (x1 < VP[0]) inked(ctx, poly([[x1, y0], [bx1, by0], [bx1, by1], [x1, y1]]), PANEL.deep, LINE);
  if (x0 > VP[0]) inked(ctx, poly([[x0, y0], [bx0, by0], [bx0, by1], [x0, y1]]), PANEL.deep, LINE);
}

/** Front face: felt panel, cream trim, fabric dots. */
function panelFace(ctx, x0, x1, y0, y1) {
  const face = new Path2D();
  face.rect(x0, y0, x1 - x0, y1 - y0);
  toon(ctx, face, { ramp: PANEL, shade: [14, 0], deep: [5, 0], light: [-7, 0] });
  ctx.save();
  ctx.clip(face);
  ctx.fillStyle = "rgba(10,28,21,0.10)";
  for (let y = y0 + 10; y < y1; y += 16) {
    for (let x = x0 + ((y / 16) % 2 ? 10 : 18); x < x1; x += 16) ctx.fillRect(x, y, 3, 3);
  }
  ctx.restore();
  const span = y1 - y0;
  const ao = ctx.createLinearGradient(0, y0, 0, y1);
  const nearCeiling = y0 < CEIL + 40;
  ao.addColorStop(nearCeiling ? 0 : 1, "rgba(10,28,21,0.28)");
  ao.addColorStop(nearCeiling ? Math.min(1, 220 / span) : 1 - Math.min(1, 220 / span), "rgba(10,28,21,0)");
  ctx.fillStyle = ao;
  ctx.fill(face);
  const trim = 14;
  ctx.strokeStyle = INK;
  ctx.lineWidth = LINE + trim;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = FRAME.base;
  ctx.lineWidth = trim;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = FRAME.shade;
  ctx.lineWidth = 4;
  ctx.strokeRect(x0 + 5, y0 + 5, x1 - x0 - 10, y1 - y0 - 10);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(x0 + trim / 2, y0 + trim / 2, x1 - x0 - trim, y1 - y0 - trim);
}

/** The bumper runs into the depth: its underside (above eye level) or top (below) shows in perspective. */
function gapFace(ctx, x0, x1, y) {
  const [bx0, by] = back(x0 - BUMPER_OVER, y);
  const [bx1] = back(x1 + BUMPER_OVER, y);
  const fill = y < VP[1] ? GOLD.deep : "#f7d374";
  inked(ctx, poly([[x0 - BUMPER_OVER, y], [x1 + BUMPER_OVER, y], [bx1, by], [bx0, by]]), fill, LINE);
}

/** Chunky gold bumper on the passage edge. */
function bumper(ctx, x0, x1, y) {
  const p = roundRect(x0 - BUMPER_OVER, y - BUMPER_H / 2, x1 - x0 + BUMPER_OVER * 2, BUMPER_H, BUMPER_H / 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = LINE * 2;
  ctx.stroke(p);
  toon(ctx, p, { ramp: GOLD, shade: [0, 9], deep: [0, 4], light: [0, 6] });
  ctx.lineWidth = LINE;
  ctx.stroke(p);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fill(roundRect(x0, y - BUMPER_H / 2 + 6, (x1 - x0) * 0.5, 6, 3));
  for (const bx of [x0 + 8, x1 - 8]) {
    inked(ctx, ellipse(bx, y + 3, 5, 5), GOLD.deep, 2.5);
  }
}

/** Cubicle rail with a department nameplate. */
function nameplate(ctx, x0, x1, y, label) {
  inked(ctx, roundRect(x0 - 4, y - 7, x1 - x0 + 8, 14, 4), FRAME.shade, 4);
  const w = (x1 - x0) * 0.72;
  const x = (x0 + x1) / 2;
  inked(ctx, roundRect(x - w / 2, y - 20, w, 40, 6), FRAME.base, 5);
  ctx.fillStyle = PANEL.deep;
  ctx.font = "800 17px Manrope, sans-serif";
  ctx.textAlign = "center";
  ctx.letterSpacing = "1px";
  ctx.fillText(label, x, y + 6);
}

function memo(ctx, x, y, a) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  inked(ctx, roundRect(-30, -38, 60, 76, 3), PAPER.base, 5);
  ctx.fillStyle = "rgba(10,28,21,0.35)";
  for (let i = 0; i < 4; i++) ctx.fillRect(-20, -22 + i * 13, i === 3 ? 22 : 40, 5);
  inked(ctx, ellipse(0, -38, 7, 7), "#e85c4a", 3);
  ctx.restore();
}

function sticky(ctx, x, y, a) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  inked(ctx, roundRect(-26, -26, 52, 52, 3), NOTE_GOLD.base, 5);
  ctx.fillStyle = NOTE_GOLD.shade;
  ctx.fillRect(-23, 14, 46, 9);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-14, -6);
  ctx.lineTo(-4, 4);
  ctx.lineTo(14, -14);
  ctx.stroke();
  ctx.restore();
}

/**
 * Soft shadow of the partition on the back wall, cast toward the lower right.
 * @param {CanvasRenderingContext2D} ctx @param {{ x: number, w: number, gapTop: number, gapBottom: number }} p
 */
export function drawPartitionShadow(ctx, p) {
  const [bx0, byTop] = back(p.x, p.gapTop);
  const [bx1, byBot] = back(p.x + p.w, p.gapBottom);
  const [, byCeil] = back(0, CEIL);
  const [, byFloor] = back(0, FLOOR);
  ctx.save();
  ctx.fillStyle = "rgba(120,86,40,0.16)";
  const dx = 34;
  const dy = 22;
  ctx.fill(roundRect(bx0 + dx, byCeil, bx1 - bx0 + 6, byTop - byCeil + dy, 22));
  ctx.fill(roundRect(bx0 + dx, byBot + dy, bx1 - bx0 + 6, byFloor - byBot, 22));
  ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, w: number, gapTop: number, gapBottom: number, decor?: number, label?: number }} p  render px
 */
export function drawPartition(ctx, p) {
  const x0 = p.x;
  const x1 = p.x + p.w;
  ctx.save();
  depthFaces(ctx, x0, x1, CEIL, p.gapTop);
  depthFaces(ctx, x0, x1, p.gapBottom, FLOOR);
  panelFace(ctx, x0, x1, CEIL - 20, p.gapTop);
  panelFace(ctx, x0, x1, p.gapBottom, FLOOR + 20);
  const mid = (x0 + x1) / 2;
  const dept = `DEPT ${String(p.label ?? 7).padStart(2, "0")}`;
  if ((p.decor ?? 0) % 2 === 0) {
    nameplate(ctx, x0, x1, p.gapTop - 260, dept);
    memo(ctx, mid, p.gapTop - 130, 0.06);
    sticky(ctx, mid + 8, p.gapBottom + 140, -0.1);
  } else {
    nameplate(ctx, x0, x1, p.gapBottom + 110, dept);
    sticky(ctx, mid - 4, p.gapTop - 120, 0.12);
    memo(ctx, mid, p.gapBottom + 240, -0.05);
  }
  gapFace(ctx, x0, x1, p.gapTop);
  gapFace(ctx, x0, x1, p.gapBottom);
  bumper(ctx, x0, x1, p.gapTop);
  bumper(ctx, x0, x1, p.gapBottom);
  ctx.restore();
}

