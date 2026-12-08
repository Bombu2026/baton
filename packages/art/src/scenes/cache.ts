// Off-screen layer caches. A static layer is painted once; a strip layer is an endless
// horizontal band painted in segments on demand, so a decor can scroll forever without
// repeating and still cost one or two blits per frame.

import type { Ctx } from "../kit";

export type LayerCanvas = OffscreenCanvas | HTMLCanvasElement;
export type CanvasFactory = (width: number, height: number) => LayerCanvas;

/** OffscreenCanvas when available, a detached <canvas> otherwise. */
export const defaultCanvasFactory: CanvasFactory = (width, height) => {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(width, height);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
};

export interface CacheOptions {
  /** Device pixels per art unit (viewport scale x devicePixelRatio / 3 for a 360x640 game). */
  readonly pixelRatio: number;
  readonly factory?: CanvasFactory;
}

function context(canvas: LayerCanvas): Ctx {
  const ctx = canvas.getContext("2d") as Ctx | null;
  if (!ctx) throw new Error("2D context unavailable for a layer cache");
  return ctx;
}

export interface StaticLayer {
  readonly canvas: LayerCanvas;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Paints a rectangle of art space once. `paint` draws in art units at their real position. */
export function paintStatic(o: CacheOptions, x: number, y: number, width: number, height: number, paint: (ctx: Ctx) => void): StaticLayer {
  const r = o.pixelRatio;
  const canvas = (o.factory ?? defaultCanvasFactory)(Math.max(1, Math.ceil(width * r)), Math.max(1, Math.ceil(height * r)));
  const ctx = context(canvas);
  ctx.scale(r, r);
  ctx.translate(-x, -y);
  paint(ctx);
  return { canvas, x, y, width, height };
}

export function blitStatic(ctx: Ctx, layer: StaticLayer, dx = 0, dy = 0): void {
  ctx.drawImage(layer.canvas, layer.x + dx, layer.y + dy, layer.width, layer.height);
}

export interface StripOptions extends CacheOptions {
  /** Top and height of the band in art units. */
  readonly y: number;
  readonly height: number;
  /** Segment width in art units. */
  readonly segment: number;
  /** How many segments to keep. */
  readonly keep?: number;
  /**
   * Paints the segments ahead of the view one slice per draw, over this many draws, so no frame
   * pays for a whole segment. 1, the default, paints the next segment at once.
   */
  readonly slices?: number;
  /** Paints world content in [x0, x1) of the band, in band coordinates (x is world, y is art). */
  readonly paint: (ctx: Ctx, x0: number, x1: number) => void;
}

export interface StripLayer {
  /** Blits the band so that world position `left` sits at screen x = 0. */
  draw(ctx: Ctx, left: number, viewWidth: number): void;
  /** Segments currently cached (for tests and budgets). */
  readonly size: () => number;
}

interface PendingSegment {
  readonly index: number;
  readonly canvas: LayerCanvas;
  readonly ctx: Ctx;
  done: number;
}

/** Segments a sliced strip prepares ahead of the view. */
const SLICED_AHEAD = 2;

/** Endless horizontal band, painted segment by segment and blitted. */
export function createStrip(o: StripOptions): StripLayer {
  let capacity = o.keep ?? 4;
  const slices = Math.max(1, Math.floor(o.slices ?? 1));
  const ahead = slices > 1 ? SLICED_AHEAD : 1;
  const cache = new Map<number, LayerCanvas>();
  const r = o.pixelRatio;
  let pending: PendingSegment | null = null;
  let scratch: Ctx | null = null;
  // Browsers record canvas drawing and rasterize it when the canvas is first used. A one-pixel
  // copy makes each slice rasterize in the frame that painted it, not all at once on the frame
  // the segment scrolls in.
  const rasterize = (canvas: LayerCanvas): void => {
    scratch ??= context((o.factory ?? defaultCanvasFactory)(1, 1));
    scratch.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
  };
  const open = (i: number): PendingSegment => {
    const canvas = (o.factory ?? defaultCanvasFactory)(Math.ceil(o.segment * r) + 1, Math.max(1, Math.ceil(o.height * r)));
    const ctx = context(canvas);
    ctx.scale(r, r);
    ctx.translate(-i * o.segment, -o.y);
    return { index: i, canvas, ctx, done: 0 };
  };
  // Slice bounds fall on whole device pixels, so the slices meet without a seam.
  const paintSlice = (p: PendingSegment): void => {
    const columns = p.canvas.width;
    const x0 = p.index * o.segment + Math.round((p.done * columns) / slices) / r;
    const x1 = p.index * o.segment + Math.round(((p.done + 1) * columns) / slices) / r;
    p.ctx.save();
    p.ctx.beginPath();
    p.ctx.rect(x0, o.y, x1 - x0, o.height);
    p.ctx.clip();
    o.paint(p.ctx, x0, x1);
    p.ctx.restore();
    rasterize(p.canvas);
    p.done++;
  };
  const store = (i: number, canvas: LayerCanvas): void => {
    cache.set(i, canvas);
    while (cache.size > capacity) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  };
  const segment = (i: number): LayerCanvas => {
    const hit = cache.get(i);
    if (hit) {
      cache.delete(i);
      cache.set(i, hit);
      return hit;
    }
    let canvas: LayerCanvas;
    if (pending !== null && pending.index === i) {
      while (pending.done < slices) paintSlice(pending);
      canvas = pending.canvas;
      pending = null;
    } else {
      const fresh = open(i);
      o.paint(fresh.ctx, i * o.segment, (i + 1) * o.segment);
      canvas = fresh.canvas;
    }
    store(i, canvas);
    return canvas;
  };
  // One slice of the first missing segment ahead of the view.
  const prepareAhead = (last: number): void => {
    if (pending !== null && (pending.index <= last || pending.index > last + ahead)) pending = null;
    for (let k = 1; pending === null && k <= ahead; k++) if (!cache.has(last + k)) pending = open(last + k);
    if (pending === null) return;
    paintSlice(pending);
    if (pending.done < slices) return;
    store(pending.index, pending.canvas);
    pending = null;
  };
  return {
    draw(ctx, left, viewWidth) {
      const first = Math.floor(left / o.segment);
      const last = Math.floor((left + viewWidth) / o.segment);
      capacity = Math.max(capacity, last - first + 1 + ahead);
      for (let i = first; i <= last; i++) {
        const c = segment(i);
        ctx.drawImage(c, i * o.segment - left, o.y, o.segment + 1 / r, o.height);
      }
      if (slices > 1) prepareAhead(last);
      else segment(last + 1);
    },
    size: () => cache.size,
  };
}

/** Pattern tile painted once and reused as a fill. */
export function createPatternTile(o: CacheOptions, width: number, height: number, paint: (ctx: Ctx) => void): LayerCanvas {
  const canvas = (o.factory ?? defaultCanvasFactory)(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  paint(context(canvas));
  return canvas;
}

/** Items laid out along a strip: index i covers [i * pitch, (i + 1) * pitch). */
export function itemsInRange(x0: number, x1: number, pitch: number, margin = 1): readonly number[] {
  const first = Math.floor(x0 / pitch) - margin;
  const last = Math.floor(x1 / pitch) + margin;
  const out: number[] = [];
  for (let i = first; i <= last; i++) out.push(i);
  return out;
}
