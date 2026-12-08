// Shared Canvas 2D primitives for direction B: cel shading in two tones, a highlight,
// a bounce rim, and a two-pass outline (one thick ink silhouette, thin inner lines).

import { INK, type Ramp } from "./palette";
import { matScale, type Mat, type Vec } from "./geom";
import { FONT_DISPLAY } from "./fonts";

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface Tone {
  readonly ramp: Ramp;
  /** Offset toward the shadow side: a crescent this thick turns `shade`. */
  readonly shade: Vec;
  /** Smaller offset: a thin `deep` rim on the shadow side. */
  readonly deep?: Vec;
  /** Offset toward the shadow side: the opposite crescent turns `light`. */
  readonly light?: Vec;
  /** Thin bounce light on the shadow edge. */
  readonly rim?: { readonly color: string; readonly off: Vec };
}

/** Standard tone for a part about `k` units thick: light from the top left. */
export function tone(r: Ramp, k: number): Tone {
  return { ramp: r, shade: [k * 0.8, k], deep: [k * 0.3, k * 0.38], light: [k * 0.42, k * 0.5] };
}

/** Same tone plus a bounce light on the shadow edge. */
export function toneRim(r: Ramp, k: number, color: string): Tone {
  return { ...tone(r, k), rim: { color, off: [k * 0.16, k * 0.2] } };
}

function clipShifted(ctx: Ctx, path: Path2D, dx: number, dy: number): void {
  ctx.translate(dx, dy);
  ctx.clip(path);
  ctx.translate(-dx, -dy);
}

function fillShifted(ctx: Ctx, path: Path2D, color: string, dx: number, dy: number): void {
  ctx.fillStyle = color;
  ctx.translate(dx, dy);
  ctx.fill(path);
  ctx.translate(-dx, -dy);
}

/**
 * Cel-shades a closed path in the current transform. Paints the highlight first and
 * narrows the clip at each step, so no composite path is ever allocated.
 */
export function toon(ctx: Ctx, path: Path2D, t: Tone): void {
  const r = t.ramp;
  ctx.save();
  ctx.clip(path);
  if (t.light) {
    ctx.fillStyle = r.light;
    ctx.fill(path);
    clipShifted(ctx, path, t.light[0], t.light[1]);
  }
  if (t.rim) {
    ctx.fillStyle = t.rim.color;
    ctx.fill(path);
    clipShifted(ctx, path, -t.rim.off[0], -t.rim.off[1]);
  }
  ctx.fillStyle = t.deep ? r.deep : r.shade;
  ctx.fill(path);
  if (t.deep) fillShifted(ctx, path, r.shade, -t.deep[0], -t.deep[1]);
  fillShifted(ctx, path, r.base, -t.shade[0], -t.shade[1]);
  ctx.restore();
}

export interface Part {
  readonly path: Path2D;
  /** Local to figure space. */
  readonly m: Mat;
  readonly tone?: Tone;
  readonly fill?: string;
  /** Drawn in local space, clipped to the part. */
  readonly detail?: ((ctx: Ctx) => void) | undefined;
  /** "outer" joins the silhouette pass. */
  readonly line?: "outer" | "inner" | "none";
  readonly lineWidth?: number;
  /** Soft painted volume over the cel shading: a light top left, a dark bottom right. */
  readonly sheen?: Sheen;
}

export interface Sheen {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly alpha: number;
}

/** Radial light-to-shadow wash, clipped by the caller. */
export function paintSheen(ctx: Ctx, path: Path2D, s: Sheen): void {
  const g = ctx.createRadialGradient(s.x - s.r * 0.45, s.y - s.r * 0.5, s.r * 0.05, s.x, s.y, s.r * 1.25);
  g.addColorStop(0, `rgba(255,250,235,${s.alpha})`);
  g.addColorStop(0.45, "rgba(255,250,235,0)");
  g.addColorStop(0.75, "rgba(10,28,21,0)");
  g.addColorStop(1, `rgba(10,28,21,${s.alpha * 0.9})`);
  ctx.fillStyle = g;
  ctx.fill(path);
}

export interface Lines {
  readonly outer: number;
  readonly inner: number;
}

const setTransform = (ctx: Ctx, m: Mat): void => ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);

/**
 * Draws parts back to front. Pass 1 lays one thick ink silhouette under every "outer" part,
 * pass 2 fills and shades each part, adds its detail, then strokes its inner line.
 */
export function drawFigure(ctx: Ctx, parts: readonly Part[], lines: Lines): void {
  ctx.save();
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const p of parts) {
    if ((p.line ?? "outer") !== "outer") continue;
    ctx.save();
    setTransform(ctx, p.m);
    ctx.lineWidth = lines.outer / matScale(p.m);
    ctx.fill(p.path);
    ctx.stroke(p.path);
    ctx.restore();
  }
  for (const p of parts) {
    ctx.save();
    setTransform(ctx, p.m);
    if (p.tone) toon(ctx, p.path, p.tone);
    else if (p.fill) {
      ctx.fillStyle = p.fill;
      ctx.fill(p.path);
    }
    if (p.detail) {
      ctx.save();
      ctx.clip(p.path);
      p.detail(ctx);
      ctx.restore();
    }
    if (p.sheen) paintSheen(ctx, p.path, p.sheen);
    if ((p.line ?? "outer") !== "none") {
      ctx.strokeStyle = INK;
      ctx.lineWidth = (p.lineWidth ?? lines.inner) / matScale(p.m);
      ctx.stroke(p.path);
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Builds a Path2D once and reuses it. Paths are created lazily, after the DOM exists. */
export function memo(build: () => Path2D): () => Path2D {
  let cached: Path2D | null = null;
  return () => {
    cached ??= build();
    return cached;
  };
}

/** Stadium shape between two points, radius r1 at the first end and r2 at the second. */
export function capsule(x1: number, y1: number, x2: number, y2: number, r1: number, r2 = r1): Path2D {
  const p = new Path2D();
  const a = Math.atan2(y2 - y1, x2 - x1);
  const n = a + Math.PI / 2;
  p.moveTo(x1 + Math.cos(n) * r1, y1 + Math.sin(n) * r1);
  p.lineTo(x2 + Math.cos(n) * r2, y2 + Math.sin(n) * r2);
  p.arc(x2, y2, r2, n, n - Math.PI, true);
  p.lineTo(x1 - Math.cos(n) * r1, y1 - Math.sin(n) * r1);
  p.arc(x1, y1, r1, n + Math.PI, n, true);
  p.closePath();
  return p;
}

export function ellipse(x: number, y: number, rx: number, ry: number, rot = 0): Path2D {
  const p = new Path2D();
  p.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2);
  return p;
}

export function roundRect(x: number, y: number, w: number, h: number, r: number): Path2D {
  const p = new Path2D();
  p.roundRect(x, y, w, h, Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)));
  return p;
}

export function poly(pts: readonly Vec[]): Path2D {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  p.closePath();
  return p;
}

/** Smooth closed curve through midpoints, with the points as quadratic controls. */
export function smoothClosed(pts: readonly Vec[]): Path2D {
  const p = new Path2D();
  const n = pts.length;
  const at = (i: number): Vec => pts[((i % n) + n) % n] ?? [0, 0];
  const mid = (i: number): Vec => [(at(i)[0] + at(i + 1)[0]) / 2, (at(i)[1] + at(i + 1)[1]) / 2];
  const start = mid(n - 1);
  p.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const c = at(i);
    const m = mid(i);
    p.quadraticCurveTo(c[0], c[1], m[0], m[1]);
  }
  p.closePath();
  return p;
}

/** Four-point sparkle with concave sides. */
export function sparkle(x: number, y: number, r: number, pinch = 0.16): Path2D {
  const tips: readonly Vec[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const p = new Path2D();
  p.moveTo(x, y - r);
  for (let i = 1; i <= 4; i++) {
    const a = tips[i - 1] ?? [0, 0];
    const b = tips[i % 4] ?? [0, 0];
    p.quadraticCurveTo(x + (a[0] + b[0]) * r * pinch, y + (a[1] + b[1]) * r * pinch, x + b[0] * r, y + b[1] * r);
  }
  p.closePath();
  return p;
}

/** Star burst with `n` points between radius r and r * inner. */
export function burst(x: number, y: number, r: number, n: number, inner: number, spin = 0): Path2D {
  const p = new Path2D();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + spin;
    const rr = i % 2 === 0 ? r : r * inner;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) p.moveTo(px, py);
    else p.lineTo(px, py);
  }
  p.closePath();
  return p;
}

/** Fills a path with a flat colour and an ink stroke in the current transform. */
export function inked(ctx: Ctx, path: Path2D, fill: string | CanvasGradient, line: number): void {
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (line > 0) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = line;
    ctx.lineJoin = "round";
    ctx.stroke(path);
  }
}

/** Ink outline under a cel-shaded fill, then a thin inner line: the look of every prop. */
export function shaded(ctx: Ctx, path: Path2D, t: Tone, outer: number, inner = outer * 0.45): void {
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = outer;
  ctx.stroke(path);
  toon(ctx, path, t);
  if (inner > 0) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = inner;
    ctx.stroke(path);
  }
}

/** Soft ground shadow. */
export function groundShadow(ctx: Ctx, x: number, y: number, rx: number, ry: number, alpha = 0.18): void {
  ctx.fillStyle = `rgba(90,62,28,${alpha})`;
  ctx.fill(ellipse(x, y, rx, ry));
}

export interface InkTextOptions {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly fill: string | CanvasGradient;
  /** Outline width; 0 for none. */
  readonly line: number;
  /** Hard drop shadow depth below the text. */
  readonly drop?: number;
  readonly align?: CanvasTextAlign;
  readonly weight?: number;
  readonly tracking?: number;
  readonly font?: string;
  readonly baseline?: CanvasTextBaseline;
}

/** Display text with an ink outline and a hard drop shadow. */
export function inkText(ctx: Ctx, o: InkTextOptions): void {
  ctx.save();
  ctx.font = `${o.weight ?? 800} ${o.size}px ${o.font ?? FONT_DISPLAY}`;
  ctx.textAlign = o.align ?? "center";
  ctx.textBaseline = o.baseline ?? "alphabetic";
  ctx.letterSpacing = `${o.tracking ?? 0}px`;
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  if (o.drop) {
    if (o.line > 0) {
      ctx.lineWidth = o.line;
      ctx.strokeText(o.text, o.x, o.y + o.drop);
    }
    ctx.fillText(o.text, o.x, o.y + o.drop);
  }
  if (o.line > 0) {
    ctx.lineWidth = o.line;
    ctx.strokeText(o.text, o.x, o.y);
  }
  ctx.fillStyle = o.fill;
  ctx.fillText(o.text, o.x, o.y);
  ctx.restore();
}

/** Plain text in the body face. */
export function label(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  o: { size: number; color: string; weight?: number; align?: CanvasTextAlign; tracking?: number; font?: string },
): void {
  ctx.save();
  ctx.font = `${o.weight ?? 800} ${o.size}px ${o.font ?? FONT_DISPLAY}`;
  ctx.textAlign = o.align ?? "center";
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = `${o.tracking ?? 0}px`;
  ctx.fillStyle = o.color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Runs `paint` translated, rotated and scaled, then restores. */
export function at(ctx: Ctx, x: number, y: number, angle: number, scale: number, paint: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  if (angle !== 0) ctx.rotate(angle);
  if (scale !== 1) ctx.scale(scale, scale);
  paint();
  ctx.restore();
}

/** Current on-screen scale of one local unit. */
export function screenScale(ctx: Ctx): number {
  const m = ctx.getTransform();
  return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
}
