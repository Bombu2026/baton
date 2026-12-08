// The Baton Corporation tonfa, measured on the brand reference (baton_wifout_bg.png):
// a straight cylinder, white and glossy on its upper 57 %, a pastel mint sleeve on the
// lower 43 % ending in a slightly flared cap, and a ribbed mint side handle with a
// round flared knob, leaving the sleeve just under the white/mint junction at a right angle.
//
// Local frame: the shaft lies on the x axis, white tip at -L/2, mint butt at +L/2,
// origin at the middle of the shaft. The side handle points toward -y.

import type { Vec } from "../geom";

export interface BatonGeometry {
  readonly length: number;
  /** Sleeve radius. */
  readonly r: number;
  /** White shaft radius, a touch thinner than the sleeve that caps it. */
  readonly rw: number;
  readonly tip: number;
  readonly junction: number;
  /** End of the T-fitting, where the sleeve steps down a hair. */
  readonly fitEnd: number;
  /** Start of the flared end cap. */
  readonly flare: number;
  readonly butt: number;
  /** Handle axis position along the shaft. */
  readonly handleX: number;
  readonly handleR: number;
  /** Radius of the fillet where the handle leaves the sleeve. */
  readonly bossR: number;
  /** Distance from the shaft axis to the end of the knob. */
  readonly reach: number;
  readonly knobR: number;
  readonly knobLen: number;
  /** Rib positions along the handle (negative y). */
  readonly ribs: readonly number[];
  readonly ribR: number;
  readonly ribW: number;
}

export const BATON_PROPORTIONS = Object.freeze({
  white: 0.57,
  sleeve: 0.43,
  diameter: 0.112,
  handleLength: 0.25,
  handleDiameter: 0.068,
  ribs: 5,
});

export function batonGeometry(length: number): BatonGeometry {
  const L = Math.max(1, length);
  const r = L * (BATON_PROPORTIONS.diameter / 2);
  const tip = -L / 2;
  const junction = tip + L * BATON_PROPORTIONS.white;
  const handleR = L * (BATON_PROPORTIONS.handleDiameter / 2);
  const reach = r + L * BATON_PROPORTIONS.handleLength;
  const knobLen = L * 0.042;
  const ribStart = r + L * 0.045;
  const ribEnd = reach - knobLen - L * 0.022;
  const ribs = Array.from({ length: BATON_PROPORTIONS.ribs }, (_, i) => -(ribStart + ((ribEnd - ribStart) * i) / (BATON_PROPORTIONS.ribs - 1)));
  return {
    length: L,
    r,
    rw: r * 0.9,
    tip,
    junction,
    fitEnd: tip + L * 0.75,
    flare: L / 2 - L * 0.045,
    butt: L / 2,
    handleX: junction + L * 0.06,
    handleR,
    bossR: handleR * 1.4,
    reach,
    knobR: L * 0.05,
    knobLen,
    ribs,
    ribR: handleR * 1.07,
    ribW: L * 0.012,
  };
}

/** Named points of the baton, in its local frame. */
export type BatonPoint = "center" | "tip" | "butt" | "junction" | "sleeve" | "grip" | "knob" | "hub";

export function batonLocal(point: BatonPoint, g: BatonGeometry): Vec {
  switch (point) {
    case "center":
      return [0, 0];
    case "tip":
      return [g.tip, 0];
    case "butt":
      return [g.butt, 0];
    case "junction":
      return [g.junction, 0];
    case "sleeve":
      return [g.handleX + (g.butt - g.handleX) * 0.5, 0];
    case "grip":
      return [g.handleX, -(g.r + (g.reach - g.knobLen - g.r) * 0.55)];
    case "knob":
      return [g.handleX, -g.reach];
    case "hub":
      return [g.handleX, 0];
  }
}

export interface BatonPlacement {
  readonly x: number;
  readonly y: number;
  readonly angle?: number;
  readonly length: number;
  /** Which named point sits at (x, y). */
  readonly pivot?: BatonPoint;
  /** Mirror across the shaft: the handle points to +y instead of -y. */
  readonly flip?: boolean;
}

/** World position of a named point for a placed baton. */
export function batonPoint(point: BatonPoint, o: BatonPlacement): Vec {
  const g = batonGeometry(o.length);
  const [px, py] = batonLocal(o.pivot ?? "center", g);
  const [lx, ly] = batonLocal(point, g);
  const s = o.flip ? -1 : 1;
  const dx = lx - px;
  const dy = (ly - py) * s;
  const a = o.angle ?? 0;
  return [o.x + dx * Math.cos(a) - dy * Math.sin(a), o.y + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** Below this many screen pixels of length, the baton switches to its simplified drawing. */
export const SIMPLE_BELOW = 64;

/**
 * Shaft colour of each cell of a straight run of `count` cells, white first.
 * With a side handle at `gripIndex`, the sleeve covers the handle cell and the
 * shorter side, the white covers the longer side, as on the reference.
 */
export function shaftMaterials(count: number, gripIndex: number | null): readonly ("white" | "sleeve")[] {
  const n = Math.max(1, Math.floor(count));
  if (gripIndex === null || gripIndex < 0 || gripIndex >= n) {
    const white = Math.min(n - 1, Math.max(1, Math.round(n * BATON_PROPORTIONS.white)));
    return Array.from({ length: n }, (_, i) => (i < white || n === 1 ? "white" : "sleeve"));
  }
  const before = gripIndex;
  const after = n - 1 - gripIndex;
  const whiteAfter = after >= before;
  return Array.from({ length: n }, (_, i) => {
    if (i === gripIndex) return "sleeve";
    const isAfter = i > gripIndex;
    return isAfter === whiteAfter ? "white" : "sleeve";
  });
}
