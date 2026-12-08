// The baton as a block-game piece. White cells for the shaft, mint cells for the sleeve,
// and a ribbed handle cell with its knob on the side. Cells of one piece merge into one
// continuous baton; a piece cut by a cleared row still reads as a piece of baton.

import { INK, SHAFT, SLEEVE } from "../palette";
import { capsule, ellipse, roundRect, toon, type Ctx, type Tone } from "../kit";
import { shaftMaterials } from "./geometry";
import type { Ramp } from "../palette";

export type BatonCellMaterial = "white" | "sleeve" | "grip";

export const LINK = Object.freeze({ up: 1, right: 2, down: 4, left: 8 });

export interface BatonCell {
  readonly col: number;
  readonly row: number;
  readonly material: BatonCellMaterial;
  /** LINK bits toward cells of the same piece. Inferred from adjacency when omitted. */
  readonly links?: number;
}

export interface BatonCellsOptions {
  /** Top-left corner of column 0, row 0. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  /** "ghost" is the landing preview. */
  readonly mode?: "solid" | "ghost";
  /** White flash over the cells, 0..1 (rows being filed). */
  readonly flash?: number;
}

const DIRS: readonly (readonly [bit: number, dc: number, dr: number])[] = [
  [LINK.up, 0, -1],
  [LINK.right, 1, 0],
  [LINK.down, 0, 1],
  [LINK.left, -1, 0],
];

const isShaft = (m: BatonCellMaterial): boolean => m !== "grip";

/** Links between adjacent cells of one piece: shaft to shaft, and the handle to its shaft cell. */
export function inferLinks(cells: readonly BatonCell[]): readonly number[] {
  const at = new Map(cells.map((c) => [`${c.col},${c.row}`, c] as const));
  return cells.map((c) => {
    let bits = 0;
    for (const [bit, dc, dr] of DIRS) {
      const n = at.get(`${c.col + dc},${c.row + dr}`);
      if (!n) continue;
      if (isShaft(c.material) && isShaft(n.material)) bits |= bit;
      else if (isShaft(c.material) !== isShaft(n.material)) bits |= bit;
    }
    return bits;
  });
}

export interface PieceShapeCell {
  readonly dx: number;
  readonly dy: number;
  readonly kind: "shaft" | "grip";
}

/**
 * Colours the shaft cells of a piece (call it on the unrotated shape and rotate the result):
 * the sleeve holds the handle and the shorter side, the white the longer side.
 */
export function assignBatonMaterials(cells: readonly PieceShapeCell[]): readonly BatonCellMaterial[] {
  const shaft = cells
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.kind === "shaft")
    .sort((a, b) => a.c.dx - b.c.dx || a.c.dy - b.c.dy);
  const grip = cells.find((c) => c.kind === "grip");
  const gripIndex = grip ? shaft.findIndex(({ c }) => Math.abs(c.dx - grip.dx) + Math.abs(c.dy - grip.dy) === 1) : -1;
  const colours = shaftMaterials(shaft.length, gripIndex >= 0 ? gripIndex : null);
  const out: BatonCellMaterial[] = cells.map(() => "grip");
  shaft.forEach(({ i }, k) => {
    out[i] = colours[k] ?? "white";
  });
  return out;
}

/** The seven pieces of Stack Ranking, unrotated: the shaft lies flat, a tonfa's handle points up. */
export const BATON_PIECES: Readonly<Record<string, readonly PieceShapeCell[]>> = Object.freeze({
  "shaft-2": [{ dx: 0, dy: 0, kind: "shaft" }, { dx: 1, dy: 0, kind: "shaft" }],
  "shaft-3": [0, 1, 2].map((dx) => ({ dx, dy: 0, kind: "shaft" as const })),
  "shaft-4": [0, 1, 2, 3].map((dx) => ({ dx, dy: 0, kind: "shaft" as const })),
  "tonfa-short": [{ dx: 0, dy: 0, kind: "grip" }, ...[0, 1, 2].map((dx) => ({ dx, dy: 1, kind: "shaft" as const }))],
  "tonfa-short-mirror": [{ dx: 2, dy: 0, kind: "grip" }, ...[0, 1, 2].map((dx) => ({ dx, dy: 1, kind: "shaft" as const }))],
  "tonfa-long": [{ dx: 1, dy: 0, kind: "grip" }, ...[0, 1, 2, 3].map((dx) => ({ dx, dy: 1, kind: "shaft" as const }))],
  "tonfa-long-mirror": [{ dx: 2, dy: 0, kind: "grip" }, ...[0, 1, 2, 3].map((dx) => ({ dx, dy: 1, kind: "shaft" as const }))],
});

/** Cells of a named piece, coloured, turned `turns` quarter turns clockwise inside its box. */
export function pieceCells(name: string, turns = 0): readonly BatonCell[] {
  const shape = BATON_PIECES[name] ?? BATON_PIECES["shaft-2"] ?? [];
  const materials = assignBatonMaterials(shape);
  const box = Math.max(...shape.map((c) => Math.max(c.dx, c.dy))) + 1;
  const n = ((turns % 4) + 4) % 4;
  return shape.map((c, i) => {
    let dx = c.dx;
    let dy = c.dy;
    for (let t = 0; t < n; t++) [dx, dy] = [box - 1 - dy, dx];
    return { col: dx, row: dy, material: materials[i] ?? "white" };
  });
}

interface CellGeo {
  readonly x: number;
  readonly y: number;
  readonly s: number;
  readonly links: number;
  readonly neighbour: (bit: number) => BatonCell | undefined;
}

const has = (links: number, bit: number): boolean => (links & bit) !== 0;

function shaftAxis(c: CellGeo): "h" | "v" {
  const shaftLink = (bit: number): boolean => has(c.links, bit) && isShaft(c.neighbour(bit)?.material ?? "grip");
  if (shaftLink(LINK.left) || shaftLink(LINK.right)) return "h";
  if (shaftLink(LINK.up) || shaftLink(LINK.down)) return "v";
  if (has(c.links, LINK.up) || has(c.links, LINK.down)) return "h";
  if (has(c.links, LINK.left) || has(c.links, LINK.right)) return "v";
  return "h";
}

/** Bar of a shaft cell: full length along linked sides, a cap on free ends. */
function shaftBar(c: CellGeo, axis: "h" | "v", pad: number): Path2D {
  const { x, y, s } = c;
  const t = s - pad * 2;
  const shaftLink = (bit: number): boolean => has(c.links, bit) && isShaft(c.neighbour(bit)?.material ?? "grip");
  if (axis === "h") {
    const x0 = shaftLink(LINK.left) ? x - 0.5 : x + pad;
    const x1 = shaftLink(LINK.right) ? x + s + 0.5 : x + s - pad;
    const p = new Path2D();
    p.roundRect(x0, y + pad, x1 - x0, t, [shaftLink(LINK.left) ? 0 : t * 0.3, shaftLink(LINK.right) ? 0 : t * 0.3, shaftLink(LINK.right) ? 0 : t * 0.3, shaftLink(LINK.left) ? 0 : t * 0.3]);
    return p;
  }
  const y0 = shaftLink(LINK.up) ? y - 0.5 : y + pad;
  const y1 = shaftLink(LINK.down) ? y + s + 0.5 : y + s - pad;
  const p = new Path2D();
  p.roundRect(x + pad, y0, t, y1 - y0, [shaftLink(LINK.up) ? 0 : t * 0.3, shaftLink(LINK.up) ? 0 : t * 0.3, shaftLink(LINK.down) ? 0 : t * 0.3, shaftLink(LINK.down) ? 0 : t * 0.3]);
  return p;
}

/** Handle cell: ribbed stem from the shaft side, knob at the far side. */
function gripShapes(c: CellGeo, pad: number): { stem: Path2D; knob: Path2D; ribs: Path2D[]; horizontal: boolean } {
  const { x, y, s } = c;
  const side = DIRS.find(([bit]) => has(c.links, bit)) ?? DIRS[2] ?? [LINK.down, 0, 1];
  const [, dc, dr] = side;
  const cx = x + s / 2;
  const cy = y + s / 2;
  const hw = s * 0.23;
  const kw = s * 0.34;
  const kl = s * 0.22;
  const from = 0.5 + pad / s;
  const to = 0.5 - pad / s;
  const sx = cx + dc * s * from;
  const sy = cy + dr * s * from;
  const ex = cx - dc * s * to;
  const ey = cy - dr * s * to;
  const kx = ex + dc * kl;
  const ky = ey + dr * kl;
  const horizontal = dr === 0;
  const stem = capsule(sx, sy, kx, ky, hw);
  const knob = horizontal ? roundRect(Math.min(ex, kx), cy - kw, Math.abs(kx - ex), kw * 2, kl * 0.45) : roundRect(cx - kw, Math.min(ey, ky), kw * 2, Math.abs(ky - ey), kl * 0.45);
  const ribs: Path2D[] = [];
  for (const f of [0.25, 0.45, 0.65]) {
    const rx = sx + (kx - sx) * f;
    const ry = sy + (ky - sy) * f;
    const rw = s * 0.05;
    ribs.push(horizontal ? roundRect(rx - rw / 2, cy - hw * 1.18, rw, hw * 2.36, rw / 2) : roundRect(cx - hw * 1.18, ry - rw / 2, hw * 2.36, rw, rw / 2));
  }
  return { stem, knob, ribs, horizontal };
}

function cellTone(r: Ramp, axis: "h" | "v", k: number): Tone {
  return axis === "h"
    ? { ramp: r, shade: [k * 0.2, k], deep: [k * 0.08, k * 0.32], light: [k * 0.1, k * 0.45] }
    : { ramp: r, shade: [k, k * 0.2], deep: [k * 0.32, k * 0.08], light: [k * 0.45, k * 0.1] };
}

/**
 * Draws baton cells in two passes (ink silhouette, then fills) so cells of one piece
 * join without a seam. Handle cells are painted before shaft cells.
 */
export function drawBatonCells(ctx: Ctx, cells: readonly BatonCell[], o: BatonCellsOptions): void {
  const s = o.size;
  const pad = s * 0.09;
  const line = Math.max(1.2, s * 0.085);
  const inferred = cells.some((c) => c.links === undefined) ? inferLinks(cells) : null;
  const at = new Map(cells.map((c) => [`${c.col},${c.row}`, c] as const));
  const geos = cells.map((c, i): CellGeo & { cell: BatonCell } => ({
    cell: c,
    x: o.x + c.col * s,
    y: o.y + c.row * s,
    s,
    links: c.links ?? inferred?.[i] ?? 0,
    neighbour: (bit) => {
      const d = DIRS.find(([b]) => b === bit);
      return d ? at.get(`${c.col + d[1]},${c.row + d[2]}`) : undefined;
    },
  }));
  const order = [...geos].sort((a, b) => Number(isShaft(a.cell.material)) - Number(isShaft(b.cell.material)));
  ctx.save();
  if (o.mode === "ghost") ctx.globalAlpha *= 0.32;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = line * 2;
  for (const g of order) {
    if (isShaft(g.cell.material)) {
      const bar = shaftBar(g, shaftAxis(g), pad);
      ctx.fill(bar);
      ctx.stroke(bar);
    } else {
      const grip = gripShapes(g, pad);
      for (const p of [grip.stem, grip.knob, ...grip.ribs]) {
        ctx.fill(p);
        ctx.stroke(p);
      }
    }
  }
  for (const g of order) {
    if (isShaft(g.cell.material)) paintShaftCell(ctx, g, pad, line);
    else paintGripCell(ctx, g, pad, line);
  }
  if (o.flash && o.flash > 0) {
    ctx.globalAlpha = Math.min(1, o.flash);
    ctx.fillStyle = "#ffffff";
    for (const g of geos) ctx.fillRect(g.x - 1, g.y - 1, s + 2, s + 2);
  }
  ctx.restore();
}

function paintShaftCell(ctx: Ctx, g: CellGeo & { cell: BatonCell }, pad: number, line: number): void {
  const axis = shaftAxis(g);
  const white = g.cell.material === "white";
  const r = white ? SHAFT : SLEEVE;
  const bar = shaftBar(g, axis, pad);
  const t = g.s - pad * 2;
  toon(ctx, bar, cellTone(r, axis, t * 0.34));
  const { x, y, s } = g;
  ctx.save();
  ctx.clip(bar);
  ctx.fillStyle = white ? "#ffffff" : SLEEVE.light;
  ctx.globalAlpha *= 0.9;
  if (axis === "h") ctx.fillRect(x - 1, y + pad + t * 0.16, s + 2, t * 0.12);
  else ctx.fillRect(x + pad + t * 0.16, y - 1, t * 0.12, s + 2);
  ctx.restore();
  const neighbourShaft = (bit: number): BatonCell | undefined => {
    const n = has(g.links, bit) ? g.neighbour(bit) : undefined;
    return n && isShaft(n.material) ? n : undefined;
  };
  ctx.strokeStyle = INK;
  for (const [bit, dc, dr] of DIRS) {
    const n = neighbourShaft(bit);
    const ex = dc > 0 ? x + s : x;
    const ey = dr > 0 ? y + s : y;
    if (n && n.material !== g.cell.material && !white) {
      const lipW = s * 0.09;
      const lip = dc !== 0 ? roundRect(dc > 0 ? ex - lipW : ex, y + pad - line * 0.2, lipW, t + line * 0.4, lipW * 0.3) : roundRect(x + pad - line * 0.2, dr > 0 ? ey - lipW : ey, t + line * 0.4, lipW, lipW * 0.3);
      ctx.fillStyle = SLEEVE.light;
      ctx.fill(lip);
      ctx.lineWidth = line * 0.55;
      ctx.stroke(lip);
    } else if (n && n.material === g.cell.material && (bit === LINK.right || bit === LINK.down)) {
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = line * 0.5;
      ctx.beginPath();
      if (dc !== 0) {
        ctx.moveTo(ex, y + pad + t * 0.15);
        ctx.lineTo(ex, y + s - pad - t * 0.15);
      } else {
        ctx.moveTo(x + pad + t * 0.15, ey);
        ctx.lineTo(x + s - pad - t * 0.15, ey);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  const alongShaft = axis === "h" ? [LINK.left, LINK.right] : [LINK.up, LINK.down];
  for (const bit of alongShaft) {
    if (neighbourShaft(bit)) continue;
    const d = DIRS.find(([b]) => b === bit);
    if (!d) continue;
    const [, dc, dr] = d;
    if (white) {
      ctx.fillStyle = SHAFT.shade;
      const fx = x + s / 2 + dc * (s / 2 - pad - t * 0.07);
      const fy = y + s / 2 + dr * (s / 2 - pad - t * 0.07);
      ctx.fill(axis === "h" ? ellipse(fx, fy, t * 0.04, t * 0.36) : ellipse(fx, fy, t * 0.36, t * 0.04));
    } else {
      const capW = s * 0.13;
      const cx = dc > 0 ? x + s - pad - capW : dc < 0 ? x + pad : x + pad - pad * 0.45;
      const cy = dr > 0 ? y + s - pad - capW : dr < 0 ? y + pad : y + pad - pad * 0.45;
      const cap = axis === "h" ? roundRect(cx, y + pad - pad * 0.45, capW, t + pad * 0.9, capW * 0.3) : roundRect(x + pad - pad * 0.45, cy, t + pad * 0.9, capW, capW * 0.3);
      ctx.fillStyle = INK;
      ctx.lineWidth = line * 2;
      ctx.stroke(cap);
      toon(ctx, cap, cellTone(SLEEVE, axis, t * 0.3));
      ctx.lineWidth = line * 0.55;
      ctx.stroke(cap);
    }
  }
}

function paintGripCell(ctx: Ctx, g: CellGeo, pad: number, line: number): void {
  const grip = gripShapes(g, pad);
  const axis = grip.horizontal ? "h" : "v";
  toon(ctx, grip.stem, cellTone(SLEEVE, axis, g.s * 0.12));
  ctx.strokeStyle = INK;
  for (const rib of grip.ribs) {
    toon(ctx, rib, cellTone(SLEEVE, axis, g.s * 0.12));
    ctx.lineWidth = line * 0.45;
    ctx.stroke(rib);
  }
  toon(ctx, grip.knob, cellTone(SLEEVE, axis, g.s * 0.16));
  ctx.lineWidth = line * 0.55;
  ctx.stroke(grip.knob);
}
