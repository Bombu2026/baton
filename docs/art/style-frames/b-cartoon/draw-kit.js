// Shared Canvas 2D primitives for direction B: cel shading in two tones,
// a highlight, and a two-pass outline (thick silhouette, thin inner lines).

import { INK } from "./palette.js";

const BIG = 1e4;

/** @typedef {{ base: string, shade: string, deep?: string, light?: string }} Ramp */
/**
 * @typedef {Object} Tone
 * @property {Ramp} ramp
 * @property {[number, number]} shade   offset toward the shadow side; a crescent this thick turns `shade`
 * @property {[number, number]} [deep]  smaller offset, the thin `deep` rim on the shadow side
 * @property {[number, number]} [light] offset toward the shadow side; the opposite crescent turns `light`
 * @property {number} [lightAlpha]
 * @property {{ color: string, off: [number, number] }} [rim]  thin bounce light on the shadow edge
 */

/** @param {number} x @param {number} y @returns {DOMMatrix} */
const shift = (x, y) => new DOMMatrix([1, 0, 0, 1, x, y]);

/**
 * Cel-shades a closed path in its current transform: base, two shadow tones, one highlight.
 * @param {CanvasRenderingContext2D} ctx @param {Path2D} path @param {Tone} tone
 */
export function toon(ctx, path, tone) {
  const { ramp } = tone;
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = tone.deep && ramp.deep ? ramp.deep : ramp.shade;
  ctx.fillRect(-BIG, -BIG, 2 * BIG, 2 * BIG);
  if (tone.deep && ramp.deep) {
    ctx.fillStyle = ramp.shade;
    fillShifted(ctx, path, -tone.deep[0], -tone.deep[1]);
  }
  ctx.fillStyle = ramp.base;
  fillShifted(ctx, path, -tone.shade[0], -tone.shade[1]);
  if (tone.rim) {
    const edge = new Path2D();
    edge.rect(-BIG, -BIG, 2 * BIG, 2 * BIG);
    edge.addPath(path, shift(-tone.rim.off[0], -tone.rim.off[1]));
    ctx.fillStyle = tone.rim.color;
    ctx.fill(edge, "evenodd");
  }
  if (tone.light && ramp.light) {
    const rim = new Path2D();
    rim.rect(-BIG, -BIG, 2 * BIG, 2 * BIG);
    rim.addPath(path, shift(tone.light[0], tone.light[1]));
    ctx.globalAlpha = tone.lightAlpha ?? 1;
    ctx.fillStyle = ramp.light;
    ctx.fill(rim, "evenodd");
  }
  ctx.restore();
}

/** @param {CanvasRenderingContext2D} ctx @param {Path2D} path @param {number} dx @param {number} dy */
function fillShifted(ctx, path, dx, dy) {
  const moved = new Path2D();
  moved.addPath(path, shift(dx, dy));
  ctx.fill(moved);
}

/**
 * @typedef {Object} Part
 * @property {Path2D} path         local path
 * @property {DOMMatrix} m         local to figure space
 * @property {Tone} [tone]
 * @property {string} [fill]
 * @property {(ctx: CanvasRenderingContext2D) => void} [detail]  drawn in local space, clipped to the part
 * @property {"outer" | "inner" | "none"} [line]  "outer" joins the silhouette pass
 * @property {number} [lineWidth]
 */

/**
 * Draws parts back to front. Pass 1 lays one thick ink silhouette under everything,
 * pass 2 fills and shades each part, then strokes its thinner inner line.
 * @param {CanvasRenderingContext2D} ctx @param {Part[]} parts
 * @param {{ outer: number, inner: number }} lines
 */
export function drawFigure(ctx, parts, lines) {
  const placed = parts.map((p) => {
    const fp = new Path2D();
    fp.addPath(p.path, p.m);
    return fp;
  });
  ctx.save();
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.lineWidth = lines.outer;
  parts.forEach((p, i) => {
    if ((p.line ?? "outer") !== "outer") return;
    ctx.fill(placed[i]);
    ctx.stroke(placed[i]);
  });
  ctx.restore();

  parts.forEach((p, i) => {
    ctx.save();
    ctx.transform(p.m.a, p.m.b, p.m.c, p.m.d, p.m.e, p.m.f);
    if (p.tone) toon(ctx, p.path, p.tone);
    else if (p.fill) {
      ctx.fillStyle = p.fill;
      ctx.fill(p.path);
    }
    if (p.detail) {
      ctx.clip(p.path);
      p.detail(ctx);
    }
    ctx.restore();
    if ((p.line ?? "outer") === "none") return;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.lineWidth = p.lineWidth ?? lines.inner;
    ctx.stroke(placed[i]);
    ctx.restore();
  });
}

/** @param {number} [a] @param {number} [sx] @param {number} [sy] @param {number} [x] @param {number} [y] */
export function mat(x = 0, y = 0, a = 0, sx = 1, sy = sx) {
  return new DOMMatrix().translateSelf(x, y).rotateSelf((a * 180) / Math.PI).scaleSelf(sx, sy);
}

/** Stadium shape between two points. */
export function capsule(x1, y1, x2, y2, r1, r2 = r1) {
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

export function ellipse(x, y, rx, ry, rot = 0) {
  const p = new Path2D();
  p.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  return p;
}

export function roundRect(x, y, w, h, r) {
  const p = new Path2D();
  p.roundRect(x, y, w, h, r);
  return p;
}

/** Smooth closed curve through points (midpoint quadratics). @param {[number, number][]} pts */
export function smoothClosed(pts) {
  const p = new Path2D();
  const n = pts.length;
  const mid = (i) => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  const start = mid(n - 1);
  p.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(i);
    p.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  p.closePath();
  return p;
}

/** Four-point sparkle with concave sides. */
export function sparkle(x, y, r, pinch = 0.16) {
  const tips = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const p = new Path2D();
  p.moveTo(x, y - r);
  for (let i = 1; i <= 4; i++) {
    const [ax, ay] = tips[i - 1];
    const [bx, by] = tips[i % 4];
    p.quadraticCurveTo(x + (ax + bx) * r * pinch, y + (ay + by) * r * pinch, x + bx * r, y + by * r);
  }
  p.closePath();
  return p;
}

/**
 * Fills a path with a flat colour and an ink stroke in the current transform.
 * @param {CanvasRenderingContext2D} ctx @param {Path2D} path @param {string} fill @param {number} line
 */
export function inked(ctx, path, fill, line) {
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (line > 0) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = line;
    ctx.lineJoin = "round";
    ctx.stroke(path);
  }
}

/**
 * Display text with an ink outline and a hard drop shadow.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ text: string, x: number, y: number, size: number, fill: string | CanvasGradient, line: number, drop?: number, align?: CanvasTextAlign, weight?: number, tracking?: number }} o
 */
export function inkText(ctx, o) {
  ctx.save();
  ctx.font = `${o.weight ?? 800} ${o.size}px Manrope, "DM Sans", sans-serif`;
  ctx.textAlign = o.align ?? "center";
  ctx.textBaseline = "alphabetic";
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
