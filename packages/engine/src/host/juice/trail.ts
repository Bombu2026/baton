export interface TrailStyle {
  readonly color: string;
  readonly width: number;
}

export interface Trail {
  push(x: number, y: number, nowMs: number): void;
  /** Tapered ribbon from the oldest live point (thin, faint) to the newest (full width). */
  draw(ctx: CanvasRenderingContext2D, nowMs: number, style: TrailStyle): void;
  clear(): void;
  readonly length: number;
}

// Ring buffer of the last positions of a moving object. Push once per frame, draw behind it.
class TrailBuffer implements Trail {
  private head = 0;
  private size = 0;
  private readonly cap: number;
  private readonly lifeMs: number;
  private readonly points: Float64Array;

  constructor(capacity: number, lifeMs: number) {
    this.cap = Math.max(2, Math.floor(capacity));
    this.lifeMs = Math.max(1, lifeMs);
    this.points = new Float64Array(this.cap * 3);
  }

  get length(): number {
    return this.size;
  }

  push(x: number, y: number, nowMs: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(nowMs)) return;
    const o = this.head * 3;
    this.points[o] = x;
    this.points[o + 1] = y;
    this.points[o + 2] = nowMs;
    this.head = (this.head + 1) % this.cap;
    this.size = Math.min(this.cap, this.size + 1);
  }

  draw(ctx: CanvasRenderingContext2D, nowMs: number, style: TrailStyle): void {
    const first = this.firstLive(nowMs);
    const live = this.size - first;
    if (live < 2) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = style.color;
    for (let k = first + 1; k < this.size; k++) {
      const a = this.offset(k - 1);
      const b = this.offset(k);
      const along = (k - first) / (live - 1);
      ctx.globalAlpha = along * (1 - (nowMs - this.points[b + 2]!) / this.lifeMs);
      ctx.lineWidth = Math.max(0.5, style.width * along);
      ctx.beginPath();
      ctx.moveTo(this.points[a]!, this.points[a + 1]!);
      ctx.lineTo(this.points[b]!, this.points[b + 1]!);
      ctx.stroke();
    }
    ctx.restore();
  }

  clear(): void {
    this.head = 0;
    this.size = 0;
  }

  // k counts from the oldest stored point (0) to the newest (size - 1).
  private offset(k: number): number {
    return ((this.head - this.size + k + this.cap) % this.cap) * 3;
  }

  private firstLive(nowMs: number): number {
    let k = 0;
    while (k < this.size && nowMs - this.points[this.offset(k) + 2]! >= this.lifeMs) k++;
    return k;
  }
}

export const createTrail = (capacity = 24, lifeMs = 220): Trail => new TrailBuffer(capacity, lifeMs);
