import { clamp01, ease, lerp } from "./ease";

export interface FloatingTextSpec {
  readonly color?: string;
  readonly outline?: string;
  readonly size?: number;
  readonly durationMs?: number;
  /** Pixels risen over the whole life. */
  readonly rise?: number;
  /** Waits this long before popping in, to stagger a number and its word. */
  readonly delayMs?: number;
}

export interface FloatingTextPose {
  readonly scale: number;
  readonly alpha: number;
  /** 0 to 1, multiplied by the spec's rise. */
  readonly rise: number;
}

export interface FloatingTextSystem {
  spawn(text: string, x: number, y: number, spec: FloatingTextSpec): void;
  update(dtMs: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
  clear(): void;
  readonly alive: number;
}

const POP_MS = 180;
const POP_SHARE = 0.3;
const POP_FROM = 0.3;
const POP_PEAK = 1.3;
const FADE_FROM = 0.6;

// Pops in past full size, settles, rises and fades out over its last 40 %.
export function floatingTextPose(ageMs: number, durationMs: number): FloatingTextPose {
  const pop = Math.min(POP_MS, durationMs * POP_SHARE);
  const p = pop > 0 ? ageMs / pop : 1;
  let scale = 1;
  if (p < 0.5) scale = lerp(POP_FROM, POP_PEAK, ease.outQuad(p / 0.5));
  else if (p < 1) scale = lerp(POP_PEAK, 1, ease.inOutQuad((p - 0.5) / 0.5));
  const t = durationMs > 0 ? clamp01(ageMs / durationMs) : 1;
  const alpha = t < FADE_FROM ? 1 : clamp01(1 - (t - FADE_FROM) / (1 - FADE_FROM));
  return { scale, alpha, rise: ease.outCubic(t) };
}

class TextPool implements FloatingTextSystem {
  private count = 0;
  private cursor = 0;
  private readonly cap: number;
  private readonly font: string;
  private readonly text: string[];
  private readonly color: string[];
  private readonly outline: string[];
  private readonly nums: Float64Array;

  // nums holds x, y, age, duration, size and rise for each slot.
  constructor(capacity: number, font: string) {
    this.cap = Math.max(1, Math.floor(capacity));
    this.font = font;
    this.text = new Array<string>(this.cap).fill("");
    this.color = new Array<string>(this.cap).fill("");
    this.outline = new Array<string>(this.cap).fill("");
    this.nums = new Float64Array(this.cap * 6);
  }

  get alive(): number {
    return this.count;
  }

  spawn(text: string, x: number, y: number, spec: FloatingTextSpec): void {
    if (text.length === 0 || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const i = this.count < this.cap ? this.count++ : this.cursor++ % this.cap;
    this.text[i] = text;
    this.color[i] = spec.color ?? "#ffffff";
    this.outline[i] = spec.outline ?? "#0a1c15";
    const o = i * 6;
    this.nums[o] = x;
    this.nums[o + 1] = y;
    this.nums[o + 2] = -Math.max(0, spec.delayMs ?? 0);
    this.nums[o + 3] = Math.max(1, spec.durationMs ?? 800);
    this.nums[o + 4] = spec.size ?? 26;
    this.nums[o + 5] = spec.rise ?? 48;
  }

  update(dtMs: number): void {
    if (!Number.isFinite(dtMs) || dtMs <= 0) return;
    for (let i = 0; i < this.count; i++) {
      const o = i * 6;
      this.nums[o + 2] = this.nums[o + 2]! + dtMs;
      if (this.nums[o + 2]! < this.nums[o + 3]!) continue;
      const last = --this.count;
      this.text[i] = this.text[last]!;
      this.color[i] = this.color[last]!;
      this.outline[i] = this.outline[last]!;
      this.nums.copyWithin(o, last * 6, last * 6 + 6);
      i--;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.count === 0) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (let i = 0; i < this.count; i++) this.drawOne(ctx, i);
    ctx.restore();
  }

  clear(): void {
    this.count = 0;
    this.cursor = 0;
  }

  private drawOne(ctx: CanvasRenderingContext2D, i: number): void {
    const o = i * 6;
    if (this.nums[o + 2]! < 0) return;
    const size = this.nums[o + 4]!;
    const pose = floatingTextPose(this.nums[o + 2]!, this.nums[o + 3]!);
    ctx.save();
    ctx.globalAlpha = pose.alpha;
    ctx.translate(this.nums[o]!, this.nums[o + 1]! - this.nums[o + 5]! * pose.rise);
    ctx.scale(pose.scale, pose.scale);
    ctx.font = `800 ${size}px ${this.font}`;
    ctx.lineWidth = Math.max(2, size * 0.2);
    ctx.strokeStyle = this.outline[i]!;
    ctx.strokeText(this.text[i]!, 0, 0);
    ctx.fillStyle = this.color[i]!;
    ctx.fillText(this.text[i]!, 0, 0);
    ctx.restore();
  }
}

export const createFloatingTexts = (capacity = 24, font = "sans-serif"): FloatingTextSystem => new TextPool(capacity, font);
