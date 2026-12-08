import { clamp, clamp01, ease } from "./ease";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../constants";

export interface CameraOptions {
  readonly width?: number;
  readonly height?: number;
  /** Largest shake offset in logical pixels, at full trauma. */
  readonly maxOffset?: number;
  /** Largest shake roll in radians, at full trauma. */
  readonly maxAngle?: number;
  /** Trauma lost per second. */
  readonly decayPerSecond?: number;
  readonly reducedMotion?: boolean;
  readonly random?: () => number;
}

export interface Camera {
  /** Adds trauma (0 to 1). The shake grows with its square and decays linearly. */
  addTrauma(amount: number): void;
  /** Impact zoom towards (x, y): holds, then eases back. Display only, the ticks keep running. */
  punch(amount: number, x: number, y: number, holdMs?: number, durationMs?: number): void;
  update(dtMs: number, nowMs: number): void;
  /** Multiplies the current transform. Call between ctx.save() and ctx.restore(). */
  apply(ctx: CanvasRenderingContext2D): void;
  reset(): void;
  readonly trauma: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly angle: number;
  readonly zoom: number;
}

export const REDUCED_SHAKE = 0.25;
export const REDUCED_ZOOM = 0.3;
const SHAKE_HZ = [11, 17, 29] as const;
const SHAKE_WEIGHTS = [0.6, 0.3, 0.1] as const;
const DEFAULT_HOLD_MS = 50;
const DEFAULT_PUNCH_MS = 260;

export const shakeAmount = (trauma: number): number => clamp01(trauma) * clamp01(trauma);

export const decayTrauma = (trauma: number, dtMs: number, perSecond: number): number =>
  Math.max(0, trauma - (perSecond * dtMs) / 1000);

// Smooth noise in [-1, 1]: three detuned sines, so the shake rolls instead of jittering.
export function shakeNoise(timeMs: number, seed: number): number {
  const t = timeMs / 1000;
  let sum = 0;
  for (let k = 0; k < SHAKE_HZ.length; k++) sum += SHAKE_WEIGHTS[k]! * Math.sin(2 * Math.PI * SHAKE_HZ[k]! * t + seed * (k + 1));
  return sum;
}

export function zoomEnvelope(ageMs: number, holdMs: number, durationMs: number): number {
  if (ageMs <= holdMs) return 1;
  const p = durationMs > 0 ? (ageMs - holdMs) / durationMs : 1;
  return p >= 1 ? 0 : 1 - ease.outCubic(p);
}

// Smallest zoom about the centre that keeps a shaken, rolled frame free of empty edges.
export function coverScale(ox: number, oy: number, angle: number, width: number, height: number): number {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const hw = width / 2;
  const hh = height / 2;
  let scale = 1;
  for (let corner = 0; corner < 4; corner++) {
    const dx = (corner & 1 ? hw : -hw) - ox;
    const dy = (corner & 2 ? hh : -hh) - oy;
    scale = Math.max(scale, Math.abs(dx * cos + dy * sin) / hw, Math.abs(-dx * sin + dy * cos) / hh);
  }
  return scale;
}

class ShakeCamera implements Camera {
  trauma = 0;
  offsetX = 0;
  offsetY = 0;
  angle = 0;
  zoom = 1;
  private nowMs = 0;
  private punchAmount = 0;
  private punchAge = 0;
  private punchHold = DEFAULT_HOLD_MS;
  private punchDuration = DEFAULT_PUNCH_MS;
  private focusX: number;
  private focusY: number;
  private readonly width: number;
  private readonly height: number;
  private readonly maxOffset: number;
  private readonly maxAngle: number;
  private readonly decay: number;
  private readonly reduced: boolean;
  private readonly seeds: readonly [number, number, number];

  constructor(o: CameraOptions) {
    const random = o.random ?? Math.random;
    this.width = o.width ?? LOGICAL_WIDTH;
    this.height = o.height ?? LOGICAL_HEIGHT;
    this.maxOffset = o.maxOffset ?? 14;
    this.maxAngle = o.maxAngle ?? 0.05;
    this.decay = o.decayPerSecond ?? 1.6;
    this.reduced = o.reducedMotion ?? false;
    this.seeds = [random() * 1000, random() * 1000, random() * 1000];
    this.focusX = this.width / 2;
    this.focusY = this.height / 2;
  }

  addTrauma(amount: number): void {
    if (!(amount > 0)) return;
    this.trauma = Math.min(1, this.trauma + amount);
    this.pose();
  }

  punch(amount: number, x: number, y: number, holdMs = DEFAULT_HOLD_MS, durationMs = DEFAULT_PUNCH_MS): void {
    const scaled = amount * (this.reduced ? REDUCED_ZOOM : 1);
    if (!(scaled > 0) || scaled < this.zoom - 1) return;
    this.punchAmount = scaled;
    this.punchAge = 0;
    this.punchHold = holdMs;
    this.punchDuration = durationMs;
    this.focusX = Number.isFinite(x) ? clamp(x, 0, this.width) : this.width / 2;
    this.focusY = Number.isFinite(y) ? clamp(y, 0, this.height) : this.height / 2;
    this.pose();
  }

  update(dtMs: number, nowMs: number): void {
    if (!Number.isFinite(dtMs) || dtMs < 0) return;
    this.trauma = decayTrauma(this.trauma, dtMs, this.decay);
    this.punchAge += dtMs;
    if (Number.isFinite(nowMs)) this.nowMs = nowMs;
    this.pose();
  }

  apply(ctx: CanvasRenderingContext2D): void {
    const shaken = this.offsetX !== 0 || this.offsetY !== 0 || this.angle !== 0;
    if (!shaken && this.zoom === 1) return;
    if (shaken) {
      const cover = coverScale(this.offsetX, this.offsetY, this.angle, this.width, this.height);
      ctx.translate(this.width / 2 + this.offsetX, this.height / 2 + this.offsetY);
      if (this.angle !== 0) ctx.rotate(this.angle);
      ctx.scale(cover, cover);
      ctx.translate(-this.width / 2, -this.height / 2);
    }
    if (this.zoom !== 1) {
      ctx.translate(this.focusX, this.focusY);
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(-this.focusX, -this.focusY);
    }
  }

  reset(): void {
    this.trauma = 0;
    this.punchAmount = 0;
    this.pose();
  }

  private pose(): void {
    const shake = shakeAmount(this.trauma) * (this.reduced ? REDUCED_SHAKE : 1);
    const [sx, sy, sa] = this.seeds;
    this.offsetX = shake === 0 ? 0 : this.maxOffset * shake * shakeNoise(this.nowMs, sx);
    this.offsetY = shake === 0 ? 0 : this.maxOffset * shake * shakeNoise(this.nowMs, sy);
    this.angle = shake === 0 || this.reduced ? 0 : this.maxAngle * shake * shakeNoise(this.nowMs, sa);
    this.zoom = 1 + this.punchAmount * zoomEnvelope(this.punchAge, this.punchHold, this.punchDuration);
  }
}

export const createCamera = (options: CameraOptions = {}): Camera => new ShakeCamera(options);
