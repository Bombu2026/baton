// Views of the baton derived from the reference drawing: thrown and spinning, rotor,
// lying on the floor, held in a fist.

import { FUR_CREAM, INK, SHAFT, SLEEVE, type Ramp } from "../palette";
import { clamp } from "../geom";
import { capsule, ellipse, groundShadow, roundRect, tone, toon, type Ctx } from "../kit";
import { batonGeometry, batonPoint, type BatonPlacement } from "./geometry";
import { drawBaton, drawBatonHandle, drawBatonShaft, type BatonStyle } from "./draw";

/** Tapered crescent along a circle (or a flattened ellipse when k < 1), thick at a1, thin at a0. */
function swoosh(cx: number, cy: number, rad: number, k: number, a0: number, a1: number, width: number): Path2D {
  const steps = 18;
  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const u = a0 + ((a1 - a0) * i) / steps;
    const w = (width / 2) * (i / steps) ** 0.8;
    const nx = Math.cos(u) * k;
    const ny = Math.sin(u);
    const n = Math.hypot(nx, ny) || 1;
    const x = cx + Math.cos(u) * rad;
    const y = cy + Math.sin(u) * rad * k;
    outer.push([x + (nx / n) * w, y + (ny / n) * w]);
    inner.push([x - (nx / n) * w, y - (ny / n) * w]);
  }
  const p = new Path2D();
  outer.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  for (let i = inner.length - 1; i >= 0; i--) {
    const pt = inner[i];
    if (pt) p.lineTo(pt[0], pt[1]);
  }
  p.closePath();
  return p;
}

export interface SpinOptions extends BatonPlacement, BatonStyle {
  /** Angular speed in radians per second; the sign gives the direction of the trails. */
  readonly spin: number;
}

/** Thrown baton turning on itself: white and mint motion arcs trail behind both ends. */
export function drawBatonSpin(ctx: Ctx, o: SpinOptions): void {
  const g = batonGeometry(o.length);
  const angle = o.angle ?? 0;
  const span = clamp(Math.abs(o.spin) * 0.045, 0, 2.2);
  if (span > 0.08) {
    const c = batonPoint("center", { ...o, pivot: o.pivot ?? "center" });
    const dir = Math.sign(o.spin) || 1;
    const line = Math.max(1, (o.line ?? clamp(o.length * 0.05, 1.2, 12)) * 0.4);
    const tipA = angle + Math.PI;
    const buttA = angle;
    ctx.save();
    ctx.lineJoin = "round";
    const arcs: [number, number, string][] = [
      [Math.abs(g.tip), tipA, "#ffffff"],
      [g.butt, buttA, SLEEVE.light],
    ];
    for (const [rad, a, color] of arcs) {
      for (const [off, w, alpha] of [[0, 1.5, 0.85], [-g.r * 2.4, 0.8, 0.5]] as const) {
        const p = swoosh(c[0], c[1], rad + off, 1, a - dir * span * (off === 0 ? 1 : 0.7), a - dir * 0.1, g.r * w);
        ctx.globalAlpha = alpha * 0.45;
        ctx.strokeStyle = "rgba(120,96,58,1)";
        ctx.lineWidth = line * 1.6;
        ctx.stroke(p);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.fill(p);
      }
    }
    ctx.restore();
  }
  drawBaton(ctx, o);
}

export interface RotorOptions extends BatonStyle {
  /** Hub: where the side handle meets the spinning shaft. */
  readonly x: number;
  readonly y: number;
  readonly length: number;
  /** Spin angle of the shaft, radians. */
  readonly spinAngle: number;
  /** Flatness of the rotor disc seen from slightly above, 0..1. */
  readonly k?: number;
  /** Motion blur amount, 0 = still, 1 = full blur. */
  readonly blur?: number;
  /** "back" is what sits behind the holder (disc, ghosts, far swoosh), "front" the rest. */
  readonly layer: "back" | "front" | "all";
  /** Draw the side handle hanging under the hub (characters draw it themselves). */
  readonly withHandle?: boolean;
}

/**
 * The baton spun flat above the head by its side handle, like a rotor. The disc shows a
 * mint inner ring (the sleeve sweeps a smaller circle than the white shaft), so the
 * blur still reads as this baton.
 */
export function drawBatonRotor(ctx: Ctx, o: RotorOptions): void {
  const g = batonGeometry(o.length);
  const k = o.k ?? 0.26;
  const blur = clamp(o.blur ?? 1, 0, 1);
  const rWhite = g.handleX - g.tip;
  const rMint = g.butt - g.handleX;
  const line = o.line ?? clamp(o.length * 0.05, 1.2, 12);
  const a = o.spinAngle;
  const front = (u: number): boolean => Math.sin(u) > 0;
  const swooshes: [number, number, number, number, string][] = [
    [rWhite + g.r, a + Math.PI - 1.5, a + Math.PI - 0.25, g.r * 1.6, "#ffffff"],
    [rWhite + g.r, a - 1.4, a - 0.45, g.r * 1.1, "#ffffff"],
    [rMint + g.r * 0.6, a - 1.3, a - 0.3, g.r * 1.1, SLEEVE.light],
  ];
  ctx.save();
  ctx.lineJoin = "round";
  if (o.layer !== "front") {
    ctx.fillStyle = `rgba(255,255,255,${0.55 * blur})`;
    ctx.fill(ellipse(o.x, o.y, rWhite + g.r, (rWhite + g.r) * k));
    ctx.strokeStyle = `rgba(120,96,58,${0.4 * blur})`;
    ctx.lineWidth = Math.max(1, line * 0.3);
    ctx.stroke(ellipse(o.x, o.y, rWhite + g.r, (rWhite + g.r) * k));
    ctx.fillStyle = `rgba(184,238,207,${0.85 * blur})`;
    ctx.fill(ellipse(o.x, o.y, rMint + g.r, (rMint + g.r) * k));
    for (let i = 3; i >= 1; i--) ghostBlade(ctx, o.x, o.y, g, a - i * 0.32, k, (0.5 / i) * blur);
  }
  for (const [rad, a0, a1, w, color] of swooshes) {
    const isFront = front((a0 + a1) / 2);
    if (o.layer === "back" && isFront) continue;
    if (o.layer === "front" && !isFront) continue;
    const p = swoosh(o.x, o.y, rad, k, a0, a1, w);
    ctx.globalAlpha = blur;
    ctx.fillStyle = color;
    ctx.fill(p);
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, line * 0.35);
    ctx.stroke(p);
    ctx.globalAlpha = 1;
  }
  if (o.withHandle && o.layer !== "front") drawBatonHandle(ctx, { x: o.x, y: o.y, angle: Math.PI, length: o.length, pivot: "hub", line, gloss: o.gloss ?? 1 });
  if (o.layer !== "back") {
    const dx = Math.cos(a);
    const dy = Math.sin(a) * k;
    const f = Math.max(0.12, Math.hypot(dx, dy));
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.scale(f, 1);
    drawBatonShaft(ctx, { x: 0, y: 0, length: o.length, pivot: "hub", line: line / ((f + 1) / 2), gloss: o.gloss ?? 1, detail: o.detail ?? "auto" });
    ctx.restore();
  }
  ctx.restore();
}

/** Faded flat copy of the shaft at a past spin angle. */
function ghostBlade(ctx: Ctx, x: number, y: number, g: ReturnType<typeof batonGeometry>, a: number, k: number, alpha: number): void {
  const dx = Math.cos(a);
  const dy = Math.sin(a) * k;
  const tipX = x - (g.handleX - g.tip) * dx;
  const tipY = y - (g.handleX - g.tip) * dy;
  const jx = x - (g.handleX - g.junction) * dx;
  const jy = y - (g.handleX - g.junction) * dy;
  const bx = x + (g.butt - g.handleX) * dx;
  const by = y + (g.butt - g.handleX) * dy;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = SHAFT.light;
  ctx.fill(capsule(tipX, tipY, jx, jy, g.r * 0.9));
  ctx.fillStyle = SLEEVE.light;
  ctx.fill(capsule(jx, jy, bx, by, g.r));
  ctx.globalAlpha = 1;
}

export interface LyingOptions extends BatonStyle {
  /** Ground contact point under the middle of the shaft. */
  readonly x: number;
  readonly y: number;
  readonly length: number;
  /** 1: white tip to the left, -1: to the right. */
  readonly facing?: 1 | -1;
}

/** Baton resting on the floor, handle up, with its contact shadow. */
export function drawBatonLying(ctx: Ctx, o: LyingOptions): void {
  const g = batonGeometry(o.length);
  groundShadow(ctx, o.x, o.y + g.r * 0.15, o.length * 0.52, g.r * 0.75, 0.22);
  const tilt = -(g.r * 0.23) / o.length;
  const { x, y, facing, ...style } = o;
  ctx.save();
  ctx.translate(x, y);
  if ((facing ?? 1) < 0) ctx.scale(-1, 1);
  drawBaton(ctx, { ...style, x: 0, y: -g.r * 1.02, angle: tilt });
  ctx.restore();
}

export interface HeldOptions extends BatonPlacement, BatonStyle {
  /** Ramp of the fist wrapped round the sleeve. */
  readonly hand?: Ramp;
}

/** Baton gripped by its mint sleeve in a cartoon fist, the side handle pointing out. */
export function drawBatonHeld(ctx: Ctx, o: HeldOptions): void {
  const pivot = o.pivot ?? "sleeve";
  drawBaton(ctx, { ...o, pivot });
  const g = batonGeometry(o.length);
  const [fx, fy] = batonPoint("sleeve", { ...o, pivot });
  const angle = o.angle ?? 0;
  const handRamp = o.hand ?? FUR_CREAM;
  const line = o.line ?? clamp(o.length * 0.05, 1.2, 12);
  const r = g.r;
  ctx.save();
  ctx.translate(fx, fy);
  ctx.rotate(angle);
  const fist = roundRect(-r * 1.4, -r * 1.75, r * 2.8, r * 3.5, r * 1.15);
  const thumb = capsule(-r * 1.1, -r * 1.55, r * 1.2, -r * 1.25, r * 0.62);
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = line;
  ctx.stroke(fist);
  toon(ctx, fist, tone(handRamp, r * 0.5));
  ctx.lineWidth = line * 0.45;
  ctx.stroke(fist);
  ctx.strokeStyle = handRamp.deep;
  ctx.lineWidth = line * 0.4;
  ctx.lineCap = "round";
  for (const k of [-0.7, 0, 0.7]) {
    ctx.beginPath();
    ctx.moveTo(k * r, -r * 0.2);
    ctx.quadraticCurveTo(k * r + r * 0.25, r * 0.6, k * r, r * 1.5);
    ctx.stroke();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = line;
  ctx.stroke(thumb);
  toon(ctx, thumb, tone(handRamp, r * 0.3));
  ctx.lineWidth = line * 0.45;
  ctx.stroke(thumb);
  ctx.restore();
}
