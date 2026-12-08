import { alpha, createLayer, seeded, type Ctx, type Layer, type Pt } from "./canvas";
import { LIGHT } from "./palette";
import { VIEW, type Rect } from "./world";

// Volumetric light is rendered at 1 px per logical unit, then stretched: the upscale is the soft penumbra.
const LIGHT_SCALE = 1;
const RAY_REACH = 520;
const SHADOW_REACH = 60;

export interface LightRig {
  readonly layer: Layer;
  readonly rays: Layer;
}

export type Occluder =
  | { readonly kind: "rect"; readonly rect: Rect; readonly opacity: number }
  | { readonly kind: "ellipse"; readonly center: Pt; readonly rx: number; readonly ry: number; readonly opacity: number };

function bakeRays(fanRadius: number): Layer {
  const layer = createLayer(RAY_REACH * 2, RAY_REACH * 2, LIGHT_SCALE);
  const { ctx } = layer;
  const rnd = seeded(7);
  const count = 64;
  ctx.translate(RAY_REACH, RAY_REACH);
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2 + rnd() * 0.02;
    const w = ((0.3 + rnd() * 0.9) * Math.PI * 2) / count;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, RAY_REACH, a, a + w);
    ctx.closePath();
    ctx.fillStyle = alpha("#ffffff", 0.4 + 0.6 * rnd() ** 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-in";
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, RAY_REACH);
  const rim = fanRadius / RAY_REACH;
  g.addColorStop(0, alpha(LIGHT.core, 0));
  g.addColorStop(rim * 0.85, alpha(LIGHT.core, 0.1));
  g.addColorStop(rim * 1.05, alpha(LIGHT.warm, 0.85));
  g.addColorStop(0.3, alpha(LIGHT.amber, 0.32));
  g.addColorStop(0.6, alpha(LIGHT.ember, 0.09));
  g.addColorStop(1, alpha(LIGHT.ember, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-RAY_REACH, -RAY_REACH, RAY_REACH * 2, RAY_REACH * 2);
  return layer;
}

export function createLightRig(fanRadius: number): LightRig {
  return { layer: createLayer(VIEW.width, VIEW.height, LIGHT_SCALE), rays: bakeRays(fanRadius) };
}

function outline(o: Occluder): readonly Pt[] {
  if (o.kind === "rect") {
    const { x, y, w, h } = o.rect;
    return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  }
  const pts: Pt[] = [];
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    pts.push({ x: o.center.x + Math.cos(a) * o.rx, y: o.center.y + Math.sin(a) * o.ry });
  }
  return pts;
}

const cross = (o: Pt, a: Pt, b: Pt): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function convexHull(points: readonly Pt[]): readonly Pt[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: readonly Pt[]): Pt[] => {
    const out: Pt[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2] ?? p, out[out.length - 1] ?? p, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

// The shadow of a convex occluder from a point light is the hull of the occluder and its far projection.
function castShadow(ctx: Ctx, source: Pt, o: Occluder): void {
  const pts = outline(o);
  const extruded = pts.map((p) => ({ x: p.x + (p.x - source.x) * SHADOW_REACH, y: p.y + (p.y - source.y) * SHADOW_REACH }));
  const hull = convexHull([...pts, ...extruded]);
  ctx.fillStyle = alpha("#000000", o.opacity);
  ctx.beginPath();
  hull.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
}

export function renderLight(rig: LightRig, source: Pt, fanRotation: number, occluders: readonly Occluder[]): void {
  const { ctx } = rig.layer;
  ctx.save();
  ctx.setTransform(LIGHT_SCALE, 0, 0, LIGHT_SCALE, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  ctx.drawImage(rig.rays.canvas, source.x - RAY_REACH, source.y - RAY_REACH, RAY_REACH * 2, RAY_REACH * 2);
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = alpha("#000000", 0.55);
  for (let i = 0; i < 5; i += 1) {
    const a = fanRotation + (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.moveTo(source.x, source.y);
    ctx.arc(source.x, source.y, RAY_REACH, a - 0.16, a + 0.12);
    ctx.closePath();
    ctx.fill();
  }
  for (const o of occluders) castShadow(ctx, source, o);
  ctx.restore();
}

export function compositeLight(ctx: Ctx, rig: LightRig, strength: number): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = strength;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(rig.layer.canvas, 0, 0, VIEW.width, VIEW.height);
  ctx.restore();
}

// Point-in-light test used by dust and banknotes, matching the shadow volumes above.
export function isLit(source: Pt, p: Pt, rects: readonly Rect[]): boolean {
  return !rects.some((r) => segmentHitsRect(source, p, r));
}

function segmentHitsRect(a: Pt, b: Pt, r: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const checks: readonly (readonly [number, number])[] = [
    [-dx, a.x - r.x],
    [dx, r.x + r.w - a.x],
    [-dy, a.y - r.y],
    [dy, r.y + r.h - a.y],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

export interface Mote {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly drift: number;
  readonly phase: number;
}

export function makeMotes(count: number, seed: number): readonly Mote[] {
  const rnd = seeded(seed);
  return Array.from({ length: count }, () => ({
    x: rnd() * VIEW.width,
    y: VIEW.ceiling + rnd() * (VIEW.floor - VIEW.ceiling),
    size: 0.35 + rnd() ** 3 * 1.6,
    drift: 4 + rnd() * 10,
    phase: rnd() * Math.PI * 2,
  }));
}

export function drawMotes(ctx: Ctx, motes: readonly Mote[], dot: Layer, time: number, source: Pt, rects: readonly Rect[]): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const m of motes) {
    const x = (m.x - time * m.drift + VIEW.width * 4) % VIEW.width;
    const y = m.y + Math.sin(time * 0.7 + m.phase) * 3;
    const p = { x, y };
    const lit = isLit(source, p, rects);
    const fall = Math.max(0, 1 - Math.hypot(x - source.x, y - source.y) / 330);
    ctx.globalAlpha = lit ? 0.25 + 0.75 * fall : 0.07;
    const size = m.size * (lit ? 2.2 : 1.6);
    ctx.drawImage(dot.canvas, x - size, y - size, size * 2, size * 2);
  }
  ctx.restore();
}
