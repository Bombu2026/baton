// The suggestion box on its scissor lift. The top face spans the rim window and the slot the
// clean window, so what the player sees is what the rules score. Art units (3 per logical px).

import { BRAND, CORAL, FRAME, GOLD, INK, PANEL, STEEL, drawBaton, ellipse, inked, label, roundRect, shaded, tone, type Ctx } from "@baton/art";
import { BOX, FLOOR_Y, type BatonView, type BoxPlace } from "./view";

const A = 3;
const FRONT_TOP = 5;
const BACK_TOP = 8;
const PLATFORM = 7;
const BASE_H = 15;
const STAGE = 46;

export interface BoxJiggle {
  /** Squash on landing: 1 is rest, below 1 squashes. */
  readonly squash: number;
  /** Rotation in radians around the bottom of the box. */
  readonly tilt: number;
  /** Extra brightness of the slot, 0..1. */
  readonly glow: number;
}

export const BOX_AT_REST: BoxJiggle = Object.freeze({ squash: 1, tilt: 0, glow: 0 });

const bottomOf = (top: number): number => top + FRONT_TOP + BOX.height;

/** Soft warm pool of light behind the box so it pops off the busy office. */
export function drawBoxHalo(ctx: Ctx, place: BoxPlace, pulse: number): void {
  const cx = place.x * A;
  const cy = (place.top + 14) * A;
  const r = (70 + pulse * 10) * A;
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
  g.addColorStop(0, `rgba(255,246,206,${0.55 + pulse * 0.15})`);
  g.addColorStop(1, "rgba(255,246,206,0)");
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
}

function wheel(ctx: Ctx, x: number, y: number, spin: number): void {
  inked(ctx, ellipse(x, y, 13, 13), "#24302c", 5);
  inked(ctx, ellipse(x, y, 6, 6), STEEL.light, 3);
  ctx.strokeStyle = STEEL.base;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(spin) * 10, y + Math.sin(spin) * 10);
  ctx.lineTo(x - Math.cos(spin) * 10, y - Math.sin(spin) * 10);
  ctx.stroke();
}

function bar(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  ctx.lineCap = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = STEEL.base;
  ctx.lineWidth = 6;
  ctx.stroke();
}

/** Scissor lift from the floor up to the bottom of the box. `roll` turns the wheels. */
export function drawLift(ctx: Ctx, place: BoxPlace, roll: number): void {
  const cx = place.x * A;
  const floor = FLOOR_Y * A;
  const deck = bottomOf(place.top) * A;
  const half = 58;
  ctx.fillStyle = "rgba(60,40,18,0.22)";
  ctx.fill(ellipse(cx + 8, floor + 6, half + 40, 16));
  const baseTop = floor - BASE_H * A;
  const span = baseTop - (deck + PLATFORM * A);
  const stages = Math.max(1, Math.round(span / (STAGE * A)));
  const h = span / stages;
  for (let i = 0; i < stages; i++) {
    const y0 = baseTop - i * h;
    const y1 = y0 - h;
    bar(ctx, cx - half + 10, y0, cx + half - 10, y1);
    bar(ctx, cx + half - 10, y0, cx - half + 10, y1);
    inked(ctx, ellipse(cx, (y0 + y1) / 2, 6, 6), GOLD.base, 3);
  }
  const chassis = roundRect(cx - half - 12, baseTop, (half + 12) * 2, BASE_H * A - 12, 10);
  shaded(ctx, chassis, tone({ base: "#2c4a40", shade: "#203a32", deep: "#162a24", light: "#3f6457" }, 6), 7, 0);
  ctx.save();
  ctx.clip(chassis);
  ctx.fillStyle = GOLD.base;
  for (let x = cx - half - 30; x < cx + half + 20; x += 34) {
    ctx.beginPath();
    ctx.moveTo(x, baseTop + BASE_H * A);
    ctx.lineTo(x + 16, baseTop);
    ctx.lineTo(x + 30, baseTop);
    ctx.lineTo(x + 14, baseTop + BASE_H * A);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke(chassis);
  wheel(ctx, cx - half + 4, floor - 8, roll);
  wheel(ctx, cx + half - 4, floor - 8, roll + 0.7);
  shaded(ctx, roundRect(cx - half - 6, deck, (half + 6) * 2, PLATFORM * A, 6), tone(STEEL, 5), 6, 0);
}

function topFace(cx: number, top: number): Path2D {
  const p = new Path2D();
  const front = (BOX.frontHalf) * A;
  const back = (2 * BOX.topHalf - BOX.frontHalf) * A;
  p.moveTo(cx - front, (top + FRONT_TOP) * A);
  p.lineTo(cx - back, (top - BACK_TOP) * A);
  p.lineTo(cx + back, (top - BACK_TOP) * A);
  p.lineTo(cx + front, (top + FRONT_TOP) * A);
  p.closePath();
  return p;
}

/** The box itself. Its local origin is the bottom centre, so a squash keeps it on the deck. */
export function drawBox(ctx: Ctx, place: BoxPlace, j: BoxJiggle, t: number): void {
  const cx = place.x * A;
  const bottom = bottomOf(place.top) * A;
  ctx.save();
  ctx.translate(cx, bottom);
  ctx.rotate(j.tilt);
  ctx.scale(1 / Math.sqrt(j.squash), j.squash);
  ctx.translate(-cx, -bottom);
  const top = place.top;
  shaded(ctx, topFace(cx, top), { ramp: PANEL, shade: [0, 0], light: [0, 7] }, 8, 0);
  const slot = roundRect(cx - BOX.slotHalf * A, (top - 3) * A, BOX.slotHalf * 2 * A, 6 * A, 9);
  inked(ctx, slot, "#06150f", 4);
  ctx.fillStyle = `rgba(138,240,180,${0.25 + 0.6 * j.glow})`;
  ctx.fillRect(cx - BOX.slotHalf * A + 8, (top + 2) * A - 3, BOX.slotHalf * 2 * A - 16, 3);
  for (const side of [-1, 1]) {
    ctx.fillStyle = GOLD.light;
    ctx.fill(ellipse(cx + side * (BOX.slotHalf + 1.5) * A, top * A, 4, 4));
  }
  const front = roundRect(cx - BOX.frontHalf * A, (top + FRONT_TOP) * A, BOX.frontHalf * 2 * A, BOX.height * A, 10);
  shaded(ctx, front, { ramp: PANEL, shade: [12, 10], deep: [4, 3], light: [-6, -6] }, 8, 0);
  const plateW = 116;
  const plateY = (top + FRONT_TOP + 7) * A;
  shaded(ctx, roundRect(cx - plateW / 2, plateY, plateW, 40, 8), tone(FRAME, 4), 5, 0);
  label(ctx, "IDEAS", cx, plateY + 30, { size: 25, color: PANEL.deep, tracking: 3 });
  inked(ctx, roundRect(cx - 11, bottom - 34, 22, 22, 5), GOLD.base, 4);
  ctx.fillStyle = INK;
  ctx.fillRect(cx - 1.5, bottom - 27, 3, 9);
  for (const sx of [-1, 1]) {
    inked(ctx, ellipse(cx + sx * (BOX.frontHalf * A - 13), (top + FRONT_TOP) * A + 14, 4.5, 4.5), GOLD.base, 2.5);
    inked(ctx, ellipse(cx + sx * (BOX.frontHalf * A - 13), bottom - 14, 4.5, 4.5), GOLD.base, 2.5);
  }
  const blink = 0.5 + 0.5 * Math.sin(t * 5);
  ctx.fillStyle = j.glow > 0.05 ? BRAND.baton : blink > 0.85 ? CORAL.light : CORAL.base;
  ctx.fill(ellipse(cx + BOX.frontHalf * A - 14, bottom - 22, 5, 5));
  ctx.restore();
}

/** Pulsing marks over the slot while the player aims: the clean window, in mint. */
export function drawTargetHint(ctx: Ctx, place: BoxPlace, t: number, strength: number): void {
  if (strength <= 0) return;
  const cx = place.x * A;
  const y = (place.top - 14) * A;
  const bob = Math.sin(t * 6) * 6;
  ctx.save();
  ctx.globalAlpha = strength;
  for (const side of [-1, 1]) {
    const x = cx + side * BOX.slotHalf * A;
    const p = new Path2D();
    p.moveTo(x, y + bob + 16);
    p.lineTo(x - side * 14, y + bob - 4);
    p.lineTo(x + side * 6, y + bob - 4);
    p.closePath();
    inked(ctx, p, BRAND.mint, 4);
  }
  ctx.restore();
}

/** A planted or entering baton, hidden under the opening. */
export function drawBatonInBox(ctx: Ctx, b: BatonView): void {
  ctx.save();
  if (b.clipBelow !== null) {
    ctx.beginPath();
    ctx.rect(-200, -400, 1480, b.clipBelow * A + 400);
    ctx.clip();
  }
  drawBaton(ctx, { x: b.x * A, y: b.y * A, angle: b.angle, length: b.length * A, pivot: "center", line: 6.5 });
  ctx.restore();
}
