import { INK, SHAFT, SLEEVE, toon, type Ctx, type Ramp, type Tone } from "@baton/art";

// Baton cells drawn as rods, not tiles. @baton/art's drawBatonCells draws a cell as a bar as
// thick as the cell, so a lone cell of a cut baton reads as a square. Here the rod is thinner
// than its cell, a cell remembers its axis, and an end that a filed row cut off is drawn
// snapped, so even a one-cell stub reads as a piece of baton.
export const UP = 1;
export const RIGHT = 2;
export const DOWN = 4;
export const LEFT = 8;

export const ROD_WHITE = 1;
export const ROD_SLEEVE = 2;
export const ROD_GRIP = 3;

export interface Rod {
  readonly col: number;
  readonly row: number;
  /** ROD_WHITE, ROD_SLEEVE or ROD_GRIP. */
  readonly mat: number;
  /** Sides joined to a cell of the same baton (UP | RIGHT | DOWN | LEFT). */
  readonly links: number;
  /** Sides that used to be joined, before a filed row took the neighbour away. */
  readonly cut: number;
  /** Axis of the shaft, or for a grip, unused. Kept so that a stub keeps its direction. */
  readonly vertical: boolean;
}

export interface RodStyle {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  /** White veil over the cells, 0..1. */
  readonly flash?: number;
  /** Paints only the silhouette in this colour (shadows, ghosts). */
  readonly silhouette?: string;
  /** Width of the silhouette rim, as a share of the normal ink line. */
  readonly rim?: number;
}

const THICK = 0.7;
const LINE = 0.075;
const TIP_R = 0.44;
const CAP_R = 0.14;
const TOOTH = 0.13;
const DIRS: readonly (readonly [bit: number, dc: number, dr: number])[] = [
  [UP, 0, -1],
  [RIGHT, 1, 0],
  [DOWN, 0, 1],
  [LEFT, -1, 0],
];

type End = "join" | "tip" | "cap" | "cut";
type Map2 = (u: number, v: number) => readonly [number, number];

interface Geo {
  readonly rod: Rod;
  readonly x: number;
  readonly y: number;
  readonly s: number;
  readonly t: number;
  readonly pad: number;
  readonly near: (bit: number) => Rod | undefined;
}

const has = (mask: number, bit: number): boolean => (mask & bit) !== 0;
const isShaft = (r: Rod | undefined): boolean => r !== undefined && r.mat !== ROD_GRIP;
const joined = (g: Geo, bit: number): boolean => has(g.rod.links, bit) && isShaft(g.near(bit));

function axisOf(g: Geo): "h" | "v" {
  if (joined(g, LEFT) || joined(g, RIGHT)) return "h";
  if (joined(g, UP) || joined(g, DOWN)) return "v";
  return g.rod.vertical ? "v" : "h";
}

function endOf(g: Geo, bit: number): End {
  if (joined(g, bit)) return "join";
  if (has(g.rod.cut, bit)) return "cut";
  return g.rod.mat === ROD_WHITE ? "tip" : "cap";
}

/** Maps rod-local (u along the axis, v across it) to art space. */
function mapper(g: Geo, axis: "h" | "v"): Map2 {
  return axis === "h" ? (u, v) => [g.x + u, g.y + v] : (u, v) => [g.x + v, g.y + u];
}

const radius = (e: End, t: number): number => (e === "tip" ? t * TIP_R : e === "cap" ? t * CAP_R : 0);

// Outline of a rod from u0 to u1, v0 to v1, with each end rounded, square, or snapped.
function rodPath(m: Map2, u0: number, u1: number, v0: number, v1: number, a: End, b: End): Path2D {
  const t = v1 - v0;
  const p = new Path2D();
  const ra = radius(a, t);
  const rb = radius(b, t);
  const pt = (u: number, v: number): void => {
    const [x, y] = m(u, v);
    p.lineTo(x, y);
  };
  const arc = (u1a: number, v1a: number, u2: number, v2: number, r: number): void => {
    const [x1, y1] = m(u1a, v1a);
    const [x2, y2] = m(u2, v2);
    p.arcTo(x1, y1, x2, y2, r);
  };
  const [sx, sy] = m(u0 + ra, v0);
  p.moveTo(sx, sy);
  pt(u1 - rb, v0);
  if (b === "cut") for (let k = 0; k <= 4; k++) pt(u1 - (k % 2) * t * TOOTH, v0 + (t * k) / 4);
  else {
    arc(u1, v0, u1, v1, rb);
    arc(u1, v1, u0, v1, rb);
  }
  pt(u0 + ra, v1);
  if (a === "cut") for (let k = 4; k >= 0; k--) pt(u0 + (k % 2) * t * TOOTH, v0 + (t * k) / 4);
  else {
    arc(u0, v1, u0, v0, ra);
    arc(u0, v0, u1, v0, ra);
  }
  p.closePath();
  return p;
}

function box(m: Map2, u0: number, u1: number, v0: number, v1: number, r: number): Path2D {
  const [x0, y0] = m(u0, v0);
  const [x1, y1] = m(u1, v1);
  const w = Math.abs(x1 - x0);
  const h = Math.abs(y1 - y0);
  const p = new Path2D();
  p.roundRect(Math.min(x0, x1), Math.min(y0, y1), w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  return p;
}

function tone(r: Ramp, axis: "h" | "v", k: number): Tone {
  return axis === "h"
    ? { ramp: r, shade: [k * 0.18, k], deep: [k * 0.06, k * 0.32], light: [k * 0.1, k * 0.42] }
    : { ramp: r, shade: [k, k * 0.18], deep: [k * 0.32, k * 0.06], light: [k * 0.42, k * 0.1] };
}

interface Shape {
  readonly body: Path2D;
  readonly extras: readonly Path2D[];
  readonly axis: "h" | "v";
  readonly paint: (ctx: Ctx, line: number) => void;
}

function shaftShape(g: Geo): Shape {
  const axis = axisOf(g);
  const m = mapper(g, axis);
  const [bitA, bitB] = axis === "h" ? [LEFT, RIGHT] : [UP, DOWN];
  const a = endOf(g, bitA);
  const b = endOf(g, bitB);
  const inset = g.pad * 0.7;
  const u0 = a === "join" ? -0.5 : inset;
  const u1 = b === "join" ? g.s + 0.5 : g.s - inset;
  const v0 = g.pad;
  const v1 = g.s - g.pad;
  const body = rodPath(m, u0, u1, v0, v1, a, b);
  const sleeve = g.rod.mat === ROD_SLEEVE;
  const extras: Path2D[] = [];
  const capW = g.s * 0.13;
  const flare = g.t * 0.08;
  if (sleeve && a === "cap") extras.push(box(m, u0 - 2, u0 + capW, v0 - flare, v1 + flare, capW * 0.3));
  if (sleeve && b === "cap") extras.push(box(m, u1 - capW, u1 + 2, v0 - flare, v1 + flare, capW * 0.3));
  const lip = g.s * 0.085;
  for (const [bit, at] of [[bitA, 0], [bitB, g.s]] as const) {
    const n = g.near(bit);
    if (sleeve && joined(g, bit) && n?.mat === ROD_WHITE) extras.push(box(m, at === 0 ? 0 : g.s - lip, at === 0 ? lip : g.s, v0 - flare * 0.6, v1 + flare * 0.6, lip * 0.3));
  }
  const paint = (ctx: Ctx, line: number): void => {
    const ramp = sleeve ? SLEEVE : SHAFT;
    toon(ctx, body, tone(ramp, axis, g.t * 0.34));
    ctx.save();
    ctx.clip(body);
    ctx.fillStyle = sleeve ? SLEEVE.light : "#ffffff";
    const [gx, gy] = m(-1, v0 + g.t * 0.15);
    const [hx, hy] = m(g.s + 1, v0 + g.t * 0.27);
    ctx.fillRect(Math.min(gx, hx), Math.min(gy, hy), Math.abs(hx - gx), Math.abs(hy - gy));
    ctx.restore();
    for (const e of extras) {
      toon(ctx, e, tone(SLEEVE, axis, g.t * 0.22));
      ctx.lineWidth = line * 0.55;
      ctx.stroke(e);
    }
    if (a === "cut" || b === "cut") {
      ctx.save();
      ctx.clip(body);
      ctx.fillStyle = sleeve ? SLEEVE.deep : SHAFT.deep;
      for (const [end, u] of [[a, u0], [b, u1]] as const) {
        if (end !== "cut") continue;
        const dir = u === u0 ? 1 : -1;
        const [cx0, cy0] = m(u, v0);
        const [cx1, cy1] = m(u + dir * g.t * 0.2, v1);
        ctx.fillRect(Math.min(cx0, cx1), Math.min(cy0, cy1), Math.abs(cx1 - cx0), Math.abs(cy1 - cy0));
      }
      ctx.restore();
    }
  };
  return { body, extras, axis, paint };
}

function gripShape(g: Geo): Shape {
  const base = DIRS.find(([bit]) => has(g.rod.links, bit)) ?? DIRS.find(([bit]) => has(g.rod.cut, bit)) ?? DIRS[2]!;
  const [bit, dc, dr] = base;
  const snapped = !has(g.rod.links, bit);
  const axis: "h" | "v" = dc !== 0 ? "h" : "v";
  const cx = g.x + g.s / 2;
  const cy = g.y + g.s / 2;
  const edgeX = cx + (dc * g.s) / 2;
  const edgeY = cy + (dr * g.s) / 2;
  // u runs from the shaft side towards the knob, v across.
  const m: Map2 = (u, v) => [edgeX - dc * u + (dr !== 0 ? v : 0), edgeY - dr * u + (dc !== 0 ? v : 0)];
  const w = g.t * 0.5;
  const ustart = snapped ? g.s * 0.06 : -g.pad - 2;
  const body = rodPath(m, ustart, g.s * 0.72, -w / 2, w / 2, snapped ? "cut" : "join", "join");
  const knob = box(m, g.s * 0.7, g.s - g.pad * 0.55, -w * 0.8, w * 0.8, w * 0.36);
  const ribs = [0.3, 0.42, 0.54].map((f) => box(m, g.s * f - g.s * 0.022, g.s * f + g.s * 0.022, -w * 0.64, w * 0.64, g.s * 0.02));
  const boss = snapped ? [] : [box(m, -g.pad * 0.1, g.s * 0.1, -w * 0.72, w * 0.72, g.s * 0.035)];
  const extras = [...boss, ...ribs, knob];
  const paint = (ctx: Ctx, line: number): void => {
    const k = g.t * 0.2;
    toon(ctx, body, tone(SLEEVE, axis, k));
    for (const e of extras) {
      toon(ctx, e, tone(SLEEVE, axis, k));
      ctx.lineWidth = line * 0.5;
      ctx.stroke(e);
    }
  };
  return { body, extras, axis, paint };
}

/**
 * Draws baton cells in two passes, an ink silhouette under everything then the fills, so the
 * cells of one baton join without a seam. Grips go first so the shaft covers their base.
 */
export function drawRods(ctx: Ctx, rods: readonly Rod[], o: RodStyle): void {
  if (rods.length === 0) return;
  const s = o.size;
  const t = s * THICK;
  const pad = (s - t) / 2;
  const line = Math.max(1.2, s * LINE);
  const at = new Map(rods.map((r) => [r.row * 64 + r.col, r] as const));
  const shapes = [...rods]
    .sort((a, b) => Number(a.mat !== ROD_GRIP) - Number(b.mat !== ROD_GRIP))
    .map((rod) => {
      const g: Geo = {
        rod,
        x: o.x + rod.col * s,
        y: o.y + rod.row * s,
        s,
        t,
        pad,
        near: (bit) => {
          const d = DIRS.find(([b]) => b === bit);
          return d ? at.get((rod.row + d[2]) * 64 + rod.col + d[1]) : undefined;
        },
      };
      return { rod, shape: rod.mat === ROD_GRIP ? gripShape(g) : shaftShape(g), g };
    });
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const ink = o.silhouette ?? INK;
  const rim = o.rim ?? 1;
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = line * 2 * rim;
  for (const { shape } of shapes) {
    for (const p of [shape.body, ...shape.extras]) {
      ctx.fill(p);
      if (rim > 0) ctx.stroke(p);
    }
  }
  if (o.silhouette === undefined) {
    ctx.strokeStyle = INK;
    for (const { shape } of shapes) shape.paint(ctx, line);
    if (o.flash !== undefined && o.flash > 0) {
      ctx.globalAlpha = Math.min(1, o.flash);
      ctx.fillStyle = "#ffffff";
      for (const { shape } of shapes) for (const p of [shape.body, ...shape.extras]) ctx.fill(p);
    }
  }
  ctx.restore();
}

/** Fills the silhouette of rods with a flat colour, without the ink rim (ghost bodies). */
export function fillRods(ctx: Ctx, rods: readonly Rod[], o: RodStyle, color: string): void {
  drawRods(ctx, rods, { ...o, silhouette: color, rim: 0 });
}
