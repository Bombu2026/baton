import { ease } from "./ease";

export interface RingSpec {
  readonly radius?: number;
  readonly color?: string;
  readonly durationMs?: number;
  readonly width?: number;
}

export interface RingSystem {
  spawn(x: number, y: number, spec: RingSpec): void;
  update(dtMs: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
  clear(): void;
  readonly alive: number;
}

const TAU = Math.PI * 2;
const START_FRACTION = 0.15;

// Shock rings that expand from an impact point and thin out as they fade. Fixed pool.
class RingPool implements RingSystem {
  private count = 0;
  private cursor = 0;
  private readonly cap: number;
  private readonly x: Float64Array;
  private readonly y: Float64Array;
  private readonly age: Float64Array;
  private readonly duration: Float64Array;
  private readonly radius: Float64Array;
  private readonly width: Float64Array;
  private readonly color: string[];

  constructor(capacity: number) {
    this.cap = Math.max(1, Math.floor(capacity));
    this.x = new Float64Array(this.cap);
    this.y = new Float64Array(this.cap);
    this.age = new Float64Array(this.cap);
    this.duration = new Float64Array(this.cap);
    this.radius = new Float64Array(this.cap);
    this.width = new Float64Array(this.cap);
    this.color = new Array<string>(this.cap).fill("");
  }

  get alive(): number {
    return this.count;
  }

  spawn(x: number, y: number, spec: RingSpec): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const i = this.count < this.cap ? this.count++ : this.cursor++ % this.cap;
    this.x[i] = x;
    this.y[i] = y;
    this.age[i] = 0;
    this.duration[i] = Math.max(1, spec.durationMs ?? 320);
    this.radius[i] = spec.radius ?? 48;
    this.width[i] = spec.width ?? 6;
    this.color[i] = spec.color ?? "#ffffff";
  }

  update(dtMs: number): void {
    if (!Number.isFinite(dtMs) || dtMs <= 0) return;
    for (let i = 0; i < this.count; i++) {
      this.age[i] = this.age[i]! + dtMs;
      if (this.age[i]! < this.duration[i]!) continue;
      const last = --this.count;
      this.x[i] = this.x[last]!;
      this.y[i] = this.y[last]!;
      this.age[i] = this.age[last]!;
      this.duration[i] = this.duration[last]!;
      this.radius[i] = this.radius[last]!;
      this.width[i] = this.width[last]!;
      this.color[i] = this.color[last]!;
      i--;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.count === 0) return;
    ctx.save();
    for (let i = 0; i < this.count; i++) {
      const t = this.age[i]! / this.duration[i]!;
      ctx.globalAlpha = (1 - t) * (1 - t);
      ctx.strokeStyle = this.color[i]!;
      ctx.lineWidth = Math.max(0.5, this.width[i]! * (1 - t));
      ctx.beginPath();
      ctx.arc(this.x[i]!, this.y[i]!, this.radius[i]! * (START_FRACTION + (1 - START_FRACTION) * ease.outCubic(t)), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  clear(): void {
    this.count = 0;
    this.cursor = 0;
  }
}

export const createRings = (capacity = 32): RingSystem => new RingPool(capacity);
