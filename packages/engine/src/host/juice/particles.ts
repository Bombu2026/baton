export const PARTICLE_KINDS = ["spark", "confetti", "dust", "bill"] as const;
export type ParticleKind = (typeof PARTICLE_KINDS)[number];

export interface EmitOptions {
  readonly kind: ParticleKind;
  readonly x: number;
  readonly y: number;
  readonly count: number;
  readonly colors?: readonly string[];
  /** Pixels per second. */
  readonly speed?: number;
  /** 0 to 1: how much of the speed is random. */
  readonly speedJitter?: number;
  /** Centre of the emission cone, in radians. Up by default. */
  readonly angle?: number;
  /** Full width of the cone, in radians. */
  readonly spread?: number;
  readonly lifeMs?: number;
  readonly lifeJitter?: number;
  readonly size?: number;
  /** Pixels per second squared, positive is down. */
  readonly gravity?: number;
  /** Velocity loss per second. */
  readonly drag?: number;
}

export interface ParticleView {
  readonly kind: ParticleKind;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly ageMs: number;
  readonly lifeMs: number;
}

export interface ParticleSystem {
  emit(options: EmitOptions): void;
  update(dtMs: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
  clear(): void;
  inspect(index: number): ParticleView | null;
  readonly alive: number;
  readonly capacity: number;
}

interface KindDefaults {
  readonly speed: number;
  readonly speedJitter: number;
  readonly spread: number;
  readonly lifeMs: number;
  readonly lifeJitter: number;
  readonly size: number;
  readonly gravity: number;
  readonly drag: number;
  readonly spin: number;
  readonly colors: readonly string[];
}

const TAU = Math.PI * 2;
const UP = -Math.PI / 2;
const MAX_DT_MS = 100;
const FADE_FROM = 0.7;
const SPARK_STREAK_S = 0.045;
const FLIP_RATE = 0.012;
const SWAY_RATE = 0.004;
const SWAY_PX = 14;
const BILL_W = 18;
const BILL_H = 10;
const BILL_INK = "rgba(10, 40, 25, 0.55)";

const DEFAULTS: Record<ParticleKind, KindDefaults> = {
  spark: { speed: 520, speedJitter: 0.6, spread: TAU, lifeMs: 440, lifeJitter: 0.4, size: 3.5, gravity: 600, drag: 3, spin: 0, colors: ["#ffd98a"] },
  confetti: { speed: 480, speedJitter: 0.5, spread: Math.PI * 0.9, lifeMs: 1500, lifeJitter: 0.35, size: 9, gravity: 520, drag: 2.2, spin: 14, colors: ["#e8bc60", "#5aea98", "#8af0b4", "#edf4eb"] },
  dust: { speed: 70, speedJitter: 0.7, spread: TAU, lifeMs: 600, lifeJitter: 0.4, size: 6, gravity: -30, drag: 2.5, spin: 0, colors: ["#edf4eb"] },
  bill: { speed: 260, speedJitter: 0.5, spread: Math.PI * 0.8, lifeMs: 2200, lifeJitter: 0.3, size: 1.3, gravity: 160, drag: 1.2, spin: 5, colors: ["#7fd99a"] },
};

const KIND_INDEX: Record<ParticleKind, number> = { spark: 0, confetti: 1, dust: 2, bill: 3 };


// A fixed pool in typed arrays: emitting and updating never allocate. Once full, new particles
// take over slots in turn.
class ParticlePool implements ParticleSystem {
  readonly capacity: number;
  private count = 0;
  private cursor = 0;
  private readonly x: Float64Array;
  private readonly y: Float64Array;
  private readonly vx: Float64Array;
  private readonly vy: Float64Array;
  private readonly age: Float64Array;
  private readonly life: Float64Array;
  private readonly size: Float64Array;
  private readonly rot: Float64Array;
  private readonly spin: Float64Array;
  private readonly phase: Float64Array;
  private readonly gravity: Float64Array;
  private readonly drag: Float64Array;
  private readonly fields: readonly Float64Array[];
  private readonly kind: Uint8Array;
  private readonly color: string[];
  private readonly random: () => number;

  constructor(capacity: number, random: () => number) {
    const cap = Math.max(1, Math.floor(capacity));
    this.capacity = cap;
    this.random = random;
    this.x = new Float64Array(cap);
    this.y = new Float64Array(cap);
    this.vx = new Float64Array(cap);
    this.vy = new Float64Array(cap);
    this.age = new Float64Array(cap);
    this.life = new Float64Array(cap);
    this.size = new Float64Array(cap);
    this.rot = new Float64Array(cap);
    this.spin = new Float64Array(cap);
    this.phase = new Float64Array(cap);
    this.gravity = new Float64Array(cap);
    this.drag = new Float64Array(cap);
    this.fields = [this.x, this.y, this.vx, this.vy, this.age, this.life, this.size, this.rot, this.spin, this.phase, this.gravity, this.drag];
    this.kind = new Uint8Array(cap);
    this.color = new Array<string>(cap).fill("");
  }

  get alive(): number {
    return this.count;
  }

  emit(o: EmitOptions): void {
    const count = Math.floor(o.count);
    if (!(count > 0) || !Number.isFinite(o.x) || !Number.isFinite(o.y)) return;
    const d = DEFAULTS[o.kind];
    const colors = o.colors !== undefined && o.colors.length > 0 ? o.colors : d.colors;
    for (let n = 0; n < count; n++) this.spawn(o, d, colors);
  }

  update(dtMs: number): void {
    if (!Number.isFinite(dtMs) || dtMs <= 0) return;
    const ms = Math.min(dtMs, MAX_DT_MS);
    for (let i = 0; i < this.count; i++) {
      this.age[i] = this.age[i]! + ms;
      if (this.age[i]! >= this.life[i]!) {
        this.moveLast(i);
        i--;
      } else this.integrate(i, ms / 1000);
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.count === 0) return;
    ctx.save();
    for (let i = 0; i < this.count; i++) this.drawOne(ctx, i);
    ctx.restore();
  }

  clear(): void {
    this.count = 0;
    this.cursor = 0;
  }

  inspect(i: number): ParticleView | null {
    if (!(i >= 0 && i < this.count)) return null;
    return {
      kind: PARTICLE_KINDS[this.kind[i]!]!,
      x: this.x[i]!,
      y: this.y[i]!,
      vx: this.vx[i]!,
      vy: this.vy[i]!,
      ageMs: this.age[i]!,
      lifeMs: this.life[i]!,
    };
  }

  private slot(): number {
    return this.count < this.capacity ? this.count++ : this.cursor++ % this.capacity;
  }

  private spawn(o: EmitOptions, d: KindDefaults, colors: readonly string[]): void {
    const r = this.random;
    const i = this.slot();
    const direction = (o.angle ?? UP) + (r() - 0.5) * (o.spread ?? d.spread);
    const speed = (o.speed ?? d.speed) * (1 - (o.speedJitter ?? d.speedJitter) * r());
    this.x[i] = o.x;
    this.y[i] = o.y;
    this.vx[i] = Math.cos(direction) * speed;
    this.vy[i] = Math.sin(direction) * speed;
    this.age[i] = 0;
    this.life[i] = Math.max(1, (o.lifeMs ?? d.lifeMs) * (1 - (o.lifeJitter ?? d.lifeJitter) * r()));
    this.size[i] = (o.size ?? d.size) * (0.7 + 0.6 * r());
    this.rot[i] = r() * TAU;
    this.spin[i] = (r() - 0.5) * 2 * d.spin;
    this.phase[i] = r() * TAU;
    this.gravity[i] = o.gravity ?? d.gravity;
    this.drag[i] = o.drag ?? d.drag;
    this.kind[i] = KIND_INDEX[o.kind];
    this.color[i] = colors[Math.floor(r() * colors.length)] ?? d.colors[0]!;
  }

  private moveLast(to: number): void {
    const from = this.count - 1;
    for (const field of this.fields) field[to] = field[from]!;
    this.kind[to] = this.kind[from]!;
    this.color[to] = this.color[from]!;
    this.count--;
  }

  private integrate(i: number, dt: number): void {
    const keep = Math.exp(-this.drag[i]! * dt);
    this.vy[i] = (this.vy[i]! + this.gravity[i]! * dt) * keep;
    this.vx[i] = this.vx[i]! * keep;
    this.x[i] = this.x[i]! + this.vx[i]! * dt;
    this.y[i] = this.y[i]! + this.vy[i]! * dt;
    this.rot[i] = this.rot[i]! + this.spin[i]! * dt;
  }

  private drawOne(ctx: CanvasRenderingContext2D, i: number): void {
    const t = this.age[i]! / this.life[i]!;
    ctx.globalAlpha = t < FADE_FROM ? 1 : Math.max(0, 1 - (t - FADE_FROM) / (1 - FADE_FROM));
    const k = this.kind[i]!;
    if (k === 0) this.drawSpark(ctx, i, t);
    else if (k === 1) this.drawConfetti(ctx, i);
    else if (k === 2) this.drawDust(ctx, i, t);
    else this.drawBill(ctx, i);
  }

  private drawSpark(ctx: CanvasRenderingContext2D, i: number, t: number): void {
    ctx.strokeStyle = this.color[i]!;
    ctx.lineWidth = Math.max(0.5, this.size[i]! * (1 - 0.6 * t));
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(this.x[i]!, this.y[i]!);
    ctx.lineTo(this.x[i]! - this.vx[i]! * SPARK_STREAK_S, this.y[i]! - this.vy[i]! * SPARK_STREAK_S);
    ctx.stroke();
  }

  private drawConfetti(ctx: CanvasRenderingContext2D, i: number): void {
    const s = this.size[i]!;
    ctx.save();
    ctx.translate(this.x[i]!, this.y[i]!);
    ctx.rotate(this.rot[i]!);
    ctx.scale(1, Math.cos(this.phase[i]! + this.age[i]! * FLIP_RATE));
    ctx.fillStyle = this.color[i]!;
    ctx.fillRect(-s / 2, -s * 0.3, s, s * 0.6);
    ctx.restore();
  }

  private drawDust(ctx: CanvasRenderingContext2D, i: number, t: number): void {
    ctx.globalAlpha *= 0.55 * (1 - t);
    ctx.fillStyle = this.color[i]!;
    ctx.beginPath();
    ctx.arc(this.x[i]!, this.y[i]!, this.size[i]! * (0.6 + 1.4 * t), 0, TAU);
    ctx.fill();
  }

  private drawBill(ctx: CanvasRenderingContext2D, i: number): void {
    const s = this.size[i]!;
    const sway = Math.sin(this.phase[i]! + this.age[i]! * SWAY_RATE);
    ctx.save();
    ctx.translate(this.x[i]! + sway * SWAY_PX, this.y[i]!);
    ctx.rotate(this.rot[i]! * 0.25 + sway * 0.5);
    ctx.scale(s, s * Math.cos(this.phase[i]! + this.age[i]! * FLIP_RATE * 0.6));
    ctx.fillStyle = this.color[i]!;
    ctx.fillRect(-BILL_W / 2, -BILL_H / 2, BILL_W, BILL_H);
    ctx.strokeStyle = BILL_INK;
    ctx.lineWidth = 1;
    ctx.strokeRect(-BILL_W / 2 + 2, -BILL_H / 2 + 2, BILL_W - 4, BILL_H - 4);
    ctx.fillStyle = BILL_INK;
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

export const createParticles = (capacity = 512, random: () => number = Math.random): ParticleSystem =>
  new ParticlePool(capacity, random);
