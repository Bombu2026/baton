// The tonfa, Baton Corporation's emblem: a white shaft, a mint side grip near one end, a knob.
// Two renderings: static (crash pose, icons) and spinning rotor (flight).

import { INK, SHAFT, GRIP } from "./palette.js";
import { toon, capsule, ellipse } from "./draw-kit.js";

const SHAFT_TONE = { ramp: SHAFT, shade: [0, 7], deep: [0, 3], light: [0, 4], lightAlpha: 1 };
const GRIP_TONE = { ramp: GRIP, shade: [4, 3], deep: [2, 1], light: [-3, 0] };

/**
 * @param {CanvasRenderingContext2D} ctx @param {Path2D} path @param {object} tone
 * @param {number} outer @param {number} inner
 */
function inkedPart(ctx, path, tone, outer, inner) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineJoin = "round";
  ctx.lineWidth = outer;
  ctx.stroke(path);
  toon(ctx, path, tone);
  ctx.lineWidth = inner;
  ctx.stroke(path);
  ctx.restore();
}

/**
 * Static tonfa. Local frame: shaft along +x from 0 to `length`, grip hanging toward +y.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, angle: number, length: number, outer?: number, inner?: number }} o
 */
export function drawTonfa(ctx, o) {
  const L = o.length;
  const r = L * 0.055;
  const gx = L * 0.17;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.angle);
  const grip = capsule(gx, 0, gx, L * 0.3, r * 0.8);
  const knob = ellipse(gx, L * 0.32, r * 1.15, r * 0.95);
  const shaft = capsule(0, 0, L, 0, r);
  const outer = o.outer ?? 10;
  const inner = o.inner ?? 5;
  inkedPart(ctx, grip, GRIP_TONE, outer, inner);
  inkedPart(ctx, knob, GRIP_TONE, outer, inner);
  inkedPart(ctx, shaft, SHAFT_TONE, outer, inner);
  ctx.fillStyle = GRIP.base;
  ctx.strokeStyle = INK;
  ctx.lineWidth = inner * 0.7;
  const collar = ellipse(gx, r * 0.35, r * 0.95, r * 0.55);
  ctx.fill(collar);
  ctx.stroke(collar);
  ctx.restore();
}

/**
 * Grip of the spinning tonfa, as figure parts: it stays sharp, the shaft above it blurs.
 * @param {number} cx rotor axis x @param {number} cy rotor plane y @param {number} len grip length
 */
export function gripPaths(cx, cy, len) {
  return {
    grip: capsule(cx, cy, cx, cy + len, 10),
    knob: ellipse(cx, cy + len + 7, 14, 11),
    tone: GRIP_TONE,
  };
}

/** Tapered crescent hugging the rotor ellipse between angles a0 and a1, constant screen thickness. */
function swoosh(cx, cy, rx, k, a0, a1, width) {
  const steps = 20;
  const outer = [];
  const inner = [];
  for (let i = 0; i <= steps; i++) {
    const u = a0 + ((a1 - a0) * i) / steps;
    const w = (width / 2) * Math.sin((Math.PI * i) / steps) ** 0.7;
    const nx = Math.cos(u) * k;
    const ny = Math.sin(u);
    const n = Math.hypot(nx, ny);
    const x = cx + Math.cos(u) * rx;
    const y = cy + Math.sin(u) * rx * k;
    outer.push([x + (nx / n) * w, y + (ny / n) * w]);
    inner.push([x - (nx / n) * w, y - (ny / n) * w]);
  }
  const p = new Path2D();
  outer.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  for (let i = inner.length - 1; i >= 0; i--) p.lineTo(inner[i][0], inner[i][1]);
  p.closePath();
  return p;
}

/**
 * Spinning shaft around the grip axis. The plane is a flattened disc (ratio `k`).
 * Cartoon blur: a tinted disc, ghost blades, and ink-rimmed swooshes that read on any background.
 * `layer` "back" draws what sits behind the holder (disc, ghosts, far swoosh), "front" the rest.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ cx: number, cy: number, radius: number, stub: number, angle: number, k: number, blur: number, outer: number, inner: number, layer: "back" | "front" }} o
 */
export function drawRotor(ctx, o) {
  const { cx, cy, radius, stub, k, blur } = o;
  const w = 11;
  const rx = radius + w;
  const ry = rx * k;
  const blade = (a) => capsule(cx - Math.cos(a) * stub, cy - Math.sin(a) * stub * k, cx + Math.cos(a) * radius, cy + Math.sin(a) * radius * k, w);
  const swooshes = [
    [o.angle - 1.6, o.angle - 0.28, 16],
    [o.angle + Math.PI - 1.4, o.angle + Math.PI - 0.4, 12],
  ];
  const isFar = ([a0, a1]) => Math.sin((a0 + a1) / 2) < 0;

  ctx.save();
  ctx.lineJoin = "round";
  if (o.layer === "back") {
    const disc = ellipse(cx, cy, rx, ry);
    ctx.fillStyle = `rgba(255,255,255,${0.5 * blur})`;
    ctx.fill(disc);
    ctx.strokeStyle = `rgba(150,112,58,${0.45 * blur})`;
    ctx.lineWidth = 3;
    ctx.stroke(disc);
    for (let i = 3; i >= 1; i--) {
      ctx.globalAlpha = (0.55 / i) * blur;
      ctx.fillStyle = "#ffffff";
      ctx.fill(blade(o.angle - i * 0.3));
    }
  }
  ctx.globalAlpha = blur;
  for (const sw of swooshes) {
    if (isFar(sw) !== (o.layer === "back")) continue;
    const p = swoosh(cx, cy, rx + 4, k, sw[0], sw[1], sw[2]);
    ctx.fillStyle = "#ffffff";
    ctx.fill(p);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke(p);
  }
  ctx.globalAlpha = 1;
  if (o.layer === "front") {
    inkedPart(ctx, blade(o.angle), SHAFT_TONE, o.outer, o.inner);
    const collar = ellipse(cx, cy + 1, 13, 7.5);
    ctx.fillStyle = GRIP.base;
    ctx.strokeStyle = INK;
    ctx.lineWidth = o.inner * 0.8;
    ctx.fill(collar);
    ctx.stroke(collar);
  }
  ctx.restore();
}
