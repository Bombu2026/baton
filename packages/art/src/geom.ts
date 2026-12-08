// Pure maths shared by every drawing: 2D affine matrices, easing, two-bone limbs,
// deterministic noise. Nothing here touches a canvas.

export type Vec = readonly [number, number];

/** 2D affine matrix in canvas order: x' = a x + c y + e, y' = b x + d y + f. */
export interface Mat {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

export const IDENTITY: Mat = Object.freeze({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

/** translate(x, y) then rotate(angle) then scale(sx, sy). */
export function mat(x = 0, y = 0, angle = 0, sx = 1, sy = sx): Mat {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { a: cos * sx, b: sin * sx, c: -sin * sy, d: cos * sy, e: x, f: y };
}

/** m then n: a point is transformed by n first, then by m. */
export function mul(m: Mat, n: Mat): Mat {
  return {
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  };
}

export function apply(m: Mat, x: number, y: number): Vec {
  return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
}

/** Mean linear scale of a matrix, used to keep ink lines at a constant width. */
export function matScale(m: Mat): number {
  return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const lerpVec = (a: Vec, b: Vec, k: number): Vec => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];

/** Shortest-path interpolation between two angles in radians. */
export function lerpAngle(a: number, b: number, k: number): number {
  const turn = Math.PI * 2;
  const d = ((((b - a) % turn) + turn * 1.5) % turn) - Math.PI;
  return a + d * k;
}

export const smoothstep = (k: number): number => {
  const x = clamp(k, 0, 1);
  return x * x * (3 - 2 * x);
};
export const easeOutCubic = (k: number): number => 1 - (1 - clamp(k, 0, 1)) ** 3;
export const easeInOutSine = (k: number): number => -(Math.cos(Math.PI * clamp(k, 0, 1)) - 1) / 2;
export function easeOutBack(k: number, overshoot = 1.7): number {
  const x = clamp(k, 0, 1) - 1;
  return 1 + (overshoot + 1) * x * x * x + overshoot * x * x;
}

/** Volume-preserving squash and stretch: k > 1 stretches tall, k < 1 squashes flat. */
export function stretch(k: number): Vec {
  const s = clamp(k, 0.4, 2.5);
  return [1 / Math.sqrt(s), s];
}

/** Two-bone limb: a root, the upper and lower directions (radians, 0 = right, PI/2 = down), lengths. */
export interface Limb {
  readonly from: Vec;
  readonly a1: number;
  readonly a2: number;
  readonly l1: number;
  readonly l2: number;
}

export interface Joints {
  readonly x0: number;
  readonly y0: number;
  readonly ex: number;
  readonly ey: number;
  readonly wx: number;
  readonly wy: number;
}

export function joints(limb: Limb): Joints {
  const [x0, y0] = limb.from;
  const ex = x0 + Math.cos(limb.a1) * limb.l1;
  const ey = y0 + Math.sin(limb.a1) * limb.l1;
  return { x0, y0, ex, ey, wx: ex + Math.cos(limb.a2) * limb.l2, wy: ey + Math.sin(limb.a2) * limb.l2 };
}

/** Two-bone inverse kinematics: the elbow bends to `side` (+1 or -1). Out-of-reach targets clamp. */
export function reach(from: Vec, to: Vec, l1: number, l2: number, side: number): Limb {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.01);
  const a = Math.atan2(dy, dx);
  const bend = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const a1 = a + side * bend;
  const ex = from[0] + Math.cos(a1) * l1;
  const ey = from[1] + Math.sin(a1) * l1;
  const wx = from[0] + Math.cos(a) * d;
  const wy = from[1] + Math.sin(a) * d;
  return { from, a1, a2: Math.atan2(wy - ey, wx - ex), l1, l2 };
}

export function lerpLimb(p: Limb, q: Limb, k: number): Limb {
  return {
    from: lerpVec(p.from, q.from, k),
    a1: lerpAngle(p.a1, q.a1, k),
    a2: lerpAngle(p.a2, q.a2, k),
    l1: lerp(p.l1, q.l1, k),
    l2: lerp(p.l2, q.l2, k),
  };
}

/** Integer hash to [0, 1). Deterministic, used for decor variation. */
export function hash01(n: number): number {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** Small seeded generator (mulberry32). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BLINK_PERIOD = 3.6;
const BLINK_LENGTH = 0.16;

/**
 * Eyelid closure in [0, 1] at time t (seconds). A blink every few seconds, with
 * a seeded jitter so two characters never blink together.
 */
export function blinkAt(t: number, seed = 0): number {
  const slot = Math.floor(t / BLINK_PERIOD);
  const start = slot * BLINK_PERIOD + hash01(slot * 31 + seed * 977) * (BLINK_PERIOD - BLINK_LENGTH * 2);
  const k = (t - start) / BLINK_LENGTH;
  if (k < 0 || k > 1) return 0;
  return Math.sin(k * Math.PI);
}

/**
 * Angle for something that trails behind a moving body (tie, tail, ponytail).
 * `rest` is the angle at rest, the velocity pulls it to point away from the motion.
 */
export function trailAngle(rest: number, vx: number, vy: number, gain = 0.012, max = 1.1): number {
  const speed = Math.hypot(vx, vy);
  if (speed < 1e-6) return rest;
  const away = Math.atan2(-vy, -vx);
  const k = clamp(speed * gain, 0, max) / max;
  return lerpAngle(rest, away, k * 0.85);
}
