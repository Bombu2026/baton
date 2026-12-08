export type Ctx = CanvasRenderingContext2D;

export interface Pt {
  readonly x: number;
  readonly y: number;
}

export interface Layer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: Ctx;
  readonly width: number;
  readonly height: number;
}

export function createLayer(width: number, height: number, scale: number): Layer {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { canvas, ctx, width, height };
}

export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function channels(hex: string): readonly [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function alpha(hex: string, a: number): string {
  const [r, g, b] = channels(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function mix(a: string, b: string, t: number): string {
  const ca = channels(a);
  const cb = channels(b);
  const out = ca.map((v, i) => Math.round(v + ((cb[i] ?? v) - v) * t));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (t: number): number => t * t * (3 - 2 * t);

export interface GlowStop {
  readonly at: number;
  readonly color: string;
}

// Radial glow baked once, then blitted with "lighter": cheap enough for 60 fps.
export function glowSprite(radius: number, scale: number, stops: readonly GlowStop[]): Layer {
  const layer = createLayer(radius * 2, radius * 2, scale);
  const g = layer.ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
  for (const s of stops) g.addColorStop(s.at, s.color);
  layer.ctx.fillStyle = g;
  layer.ctx.fillRect(0, 0, radius * 2, radius * 2);
  return layer;
}

const SHADOW_SHIFT = 6000;

// Soft single-colour shapes through the shadow trick, which also works where ctx.filter does not (iOS Safari).
export function softShapes(width: number, height: number, scale: number, blur: number, color: string, draw: (ctx: Ctx) => void): Layer {
  const layer = createLayer(width, height, scale);
  const { ctx } = layer;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur * scale;
  ctx.shadowOffsetX = SHADOW_SHIFT * scale;
  ctx.translate(-SHADOW_SHIFT, 0);
  ctx.fillStyle = "#000";
  ctx.strokeStyle = "#000";
  draw(ctx);
  ctx.restore();
  return layer;
}

export function blit(ctx: Ctx, layer: Layer, x: number, y: number): void {
  ctx.drawImage(layer.canvas, x, y, layer.width, layer.height);
}

export function blitCentered(ctx: Ctx, layer: Layer, x: number, y: number, size = 1): void {
  const w = layer.width * size;
  const h = layer.height * size;
  ctx.drawImage(layer.canvas, x - w / 2, y - h / 2, w, h);
}

export function ellipsePath(ctx: Ctx, x: number, y: number, rx: number, ry: number, rotation = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rotation, 0, Math.PI * 2);
}

export function polygon(ctx: Ctx, points: readonly Pt[]): void {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

export function strokePath(ctx: Ctx, points: readonly Pt[], width: number, color: string): void {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

// Catmull-Rom through the points, for limbs and ties that must bend smoothly.
export function smoothPath(ctx: Ctx, points: readonly Pt[]): void {
  ctx.beginPath();
  const first = points[0];
  if (!first) return;
  ctx.moveTo(first.x, first.y);
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    if (!p0 || !p1 || !p2 || !p3) continue;
    ctx.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
  }
}

export function rotate(p: Pt, angle: number, origin: Pt = { x: 0, y: 0 }): Pt {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  return { x: origin.x + dx * c - dy * s, y: origin.y + dx * s + dy * c };
}
