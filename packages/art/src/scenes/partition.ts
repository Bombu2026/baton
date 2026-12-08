// Office partitions that bar the duct: felt panels with a cream trim, a gold bumper on
// each side of the passage, depth faces toward the vanishing point, and pinned clutter
// that changes from one partition to the next.

import { CORAL, FRAME, GOLD, INK, NOTE_CORAL, NOTE_GOLD, NOTE_MINT, PANEL, PAPER } from "../palette";
import { hash01, type Vec } from "../geom";
import { ellipse, inked, label, poly, roundRect, toon, type Ctx } from "../kit";
import { drawBaton } from "../baton";
import { DUCT, ductBack } from "./duct-geometry";

const LINE = 6;
const BUMPER_H = 36;
const BUMPER_OVER = 12;

export interface PartitionSpec {
  /** Left edge and width on the front plane, art units. */
  readonly x: number;
  readonly w: number;
  readonly gapTop: number;
  readonly gapBottom: number;
  /** Seed for the pinned clutter and the department number. */
  readonly index: number;
}

function depthFaces(ctx: Ctx, x0: number, x1: number, y0: number, y1: number): void {
  const [bx0, by0] = ductBack(x0, y0);
  const [bx1, by1] = ductBack(x1, y1);
  ctx.lineJoin = "round";
  if (x1 < DUCT.VP[0]) inked(ctx, poly([[x1, y0], [bx1, by0], [bx1, by1], [x1, y1]]), PANEL.deep, LINE);
  if (x0 > DUCT.VP[0]) inked(ctx, poly([[x0, y0], [bx0, by0], [bx0, by1], [x0, y1]]), PANEL.deep, LINE);
}

const feltCache = new WeakMap<object, CanvasPattern | null>();

/** Felt weave as a pattern, built once per context. */
function felt(ctx: Ctx): CanvasPattern | null {
  if (feltCache.has(ctx)) return feltCache.get(ctx) ?? null;
  let pattern: CanvasPattern | null = null;
  if (typeof OffscreenCanvas === "function") {
    const tile = new OffscreenCanvas(32, 32);
    const t = tile.getContext("2d");
    if (t) {
      t.fillStyle = "rgba(10,28,21,0.10)";
      for (let y = 0; y < 32; y += 8) for (let x = (y / 8) % 2 ? 2 : 6; x < 32; x += 8) t.fillRect(x, y, 2.5, 2.5);
      t.fillStyle = "rgba(255,255,255,0.06)";
      for (let y = 4; y < 32; y += 8) for (let x = 0; x < 32; x += 8) t.fillRect(x, y, 2, 1.5);
      pattern = ctx.createPattern(tile, "repeat");
    }
  }
  feltCache.set(ctx, pattern);
  return pattern;
}

function panelFace(ctx: Ctx, x0: number, x1: number, y0: number, y1: number): void {
  const face = new Path2D();
  face.rect(x0, y0, x1 - x0, y1 - y0);
  toon(ctx, face, { ramp: PANEL, shade: [14, 0], deep: [5, 0], light: [-7, 0] });
  const pattern = felt(ctx);
  if (pattern) {
    ctx.fillStyle = pattern;
    ctx.fill(face);
  }
  ctx.strokeStyle = "rgba(10,28,21,0.16)";
  ctx.lineWidth = 3;
  const mid = (x0 + x1) / 2;
  for (let y = y0 + 120; y < y1 - 60; y += 260) {
    ctx.beginPath();
    ctx.moveTo(x0 + 12, y);
    ctx.lineTo(x1 - 12, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(mid, y0 + 20);
  ctx.lineTo(mid, y1 - 20);
  ctx.stroke();
  const span = y1 - y0;
  const ao = ctx.createLinearGradient(0, y0, 0, y1);
  const nearCeiling = y0 < DUCT.CEIL + 40;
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

function gapFace(ctx: Ctx, x0: number, x1: number, y: number): void {
  const [bx0, by] = ductBack(x0 - BUMPER_OVER, y);
  const [bx1] = ductBack(x1 + BUMPER_OVER, y);
  inked(ctx, poly([[x0 - BUMPER_OVER, y], [x1 + BUMPER_OVER, y], [bx1, by], [bx0, by]]), y < DUCT.VP[1] ? GOLD.deep : "#f7d374", LINE);
}

function bumper(ctx: Ctx, x0: number, x1: number, y: number): void {
  const p = roundRect(x0 - BUMPER_OVER, y - BUMPER_H / 2, x1 - x0 + BUMPER_OVER * 2, BUMPER_H, BUMPER_H / 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = LINE * 2;
  ctx.stroke(p);
  toon(ctx, p, { ramp: GOLD, shade: [0, 9], deep: [0, 4], light: [0, 6] });
  ctx.lineWidth = LINE;
  ctx.stroke(p);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fill(roundRect(x0, y - BUMPER_H / 2 + 6, (x1 - x0) * 0.5, 6, 3));
  for (const bx of [x0 + 8, x1 - 8]) inked(ctx, ellipse(bx, y + 3, 5, 5), GOLD.deep, 2.5);
}

function nameplate(ctx: Ctx, x0: number, x1: number, y: number, text: string): void {
  inked(ctx, roundRect(x0 - 4, y - 7, x1 - x0 + 8, 14, 4), FRAME.shade, 4);
  const w = (x1 - x0) * 0.74;
  const x = (x0 + x1) / 2;
  inked(ctx, roundRect(x - w / 2, y - 20, w, 40, 6), FRAME.base, 5);
  label(ctx, text, x, y + 6, { size: 17, color: PANEL.deep, tracking: 1 });
}

function memo(ctx: Ctx, x: number, y: number, a: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  inked(ctx, roundRect(-30, -38, 60, 76, 3), PAPER.base, 5);
  ctx.fillStyle = "rgba(10,28,21,0.35)";
  for (let i = 0; i < 4; i++) ctx.fillRect(-20, -22 + i * 13, i === 3 ? 22 : 40, 5);
  inked(ctx, ellipse(0, -38, 7, 7), CORAL.shade, 3);
  ctx.restore();
}

function sticky(ctx: Ctx, x: number, y: number, a: number, k: number): void {
  const ramp = [NOTE_GOLD, NOTE_MINT, NOTE_CORAL][k % 3] ?? NOTE_GOLD;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  inked(ctx, roundRect(-26, -26, 52, 52, 3), ramp.base, 5);
  ctx.fillStyle = ramp.shade;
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

/** Small framed photo of the baton, pinned crooked. */
function photo(ctx: Ctx, x: number, y: number, a: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  inked(ctx, roundRect(-34, -28, 68, 56, 4), GOLD.base, 5);
  inked(ctx, roundRect(-26, -20, 52, 40, 2), "#cfeee0", 3);
  drawBaton(ctx, { x: 0, y: 2, angle: -0.5, length: 44, detail: "simple", line: 2.2 });
  ctx.restore();
}

/** Mini calendar with a circled day. */
function calendar(ctx: Ctx, x: number, y: number): void {
  inked(ctx, roundRect(x - 30, y - 34, 60, 68, 4), PAPER.base, 5);
  ctx.fillStyle = CORAL.base;
  ctx.fillRect(x - 27, y - 31, 54, 14);
  ctx.fillStyle = "rgba(10,28,21,0.3)";
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) ctx.fillRect(x - 22 + c * 13, y - 10 + r * 13, 7, 7);
  ctx.strokeStyle = CORAL.deep;
  ctx.lineWidth = 3;
  ctx.stroke(ellipse(x + 8, y + 9, 9, 8));
}

type Pin = (ctx: Ctx, x: number, y: number, a: number) => void;
const PINS: readonly Pin[] = [memo, (c, x, y, a) => sticky(c, x, y, a, 0), photo, (c, x, y) => calendar(c, x, y), (c, x, y, a) => sticky(c, x, y, a, 1)];

/** Soft shadow of a partition on the back wall, cast toward the lower right. */
export function drawPartitionShadow(ctx: Ctx, p: PartitionSpec): void {
  const [bx0, byTop] = ductBack(p.x, p.gapTop);
  const [bx1, byBot] = ductBack(p.x + p.w, p.gapBottom);
  ctx.fillStyle = "rgba(120,86,40,0.16)";
  ctx.fill(roundRect(bx0 + 34, DUCT.BACK_CEIL, bx1 - bx0 + 6, byTop - DUCT.BACK_CEIL + 22, 22));
  ctx.fill(roundRect(bx0 + 34, byBot + 22, bx1 - bx0 + 6, DUCT.BACK_FLOOR - byBot, 22));
}

export function drawPartition(ctx: Ctx, p: PartitionSpec): void {
  const x0 = p.x;
  const x1 = p.x + p.w;
  ctx.save();
  depthFaces(ctx, x0, x1, DUCT.CEIL, p.gapTop);
  depthFaces(ctx, x0, x1, p.gapBottom, DUCT.FLOOR);
  panelFace(ctx, x0, x1, DUCT.CEIL - 20, p.gapTop);
  panelFace(ctx, x0, x1, p.gapBottom, DUCT.FLOOR + 20);
  const mid = (x0 + x1) / 2;
  const h = (k: number): number => hash01(p.index * 17 + k);
  const dept = `DEPT ${String((p.index % 99) + 1).padStart(2, "0")}`;
  const top = h(1) > 0.5;
  const pins: Vec[] = [];
  if (p.gapTop - DUCT.CEIL > 340) pins.push([mid, p.gapTop - 120 - h(2) * 60]);
  if (p.gapTop - DUCT.CEIL > 560) pins.push([mid + 4, p.gapTop - 380]);
  if (DUCT.FLOOR - p.gapBottom > 340) pins.push([mid, p.gapBottom + 150 + h(3) * 60]);
  if (DUCT.FLOOR - p.gapBottom > 560) pins.push([mid - 4, p.gapBottom + 400]);
  pins.forEach(([px, py], k) => {
    const pin = PINS[Math.floor(h(10 + k) * PINS.length)] ?? memo;
    pin(ctx, px, py, (h(20 + k) - 0.5) * 0.3);
  });
  if (top && p.gapTop - DUCT.CEIL > 300) nameplate(ctx, x0, x1, p.gapTop - 250, dept);
  else if (DUCT.FLOOR - p.gapBottom > 260) nameplate(ctx, x0, x1, p.gapBottom + 80, dept);
  gapFace(ctx, x0, x1, p.gapTop);
  gapFace(ctx, x0, x1, p.gapBottom);
  bumper(ctx, x0, x1, p.gapTop);
  bumper(ctx, x0, x1, p.gapBottom);
  ctx.restore();
}
