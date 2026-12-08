// Display-only effects drawn with the art kit, in art units (1080x1920): banknotes and coins
// that flutter and fall, coins that fly to the score, and the rotor's downwash. Fixed pools,
// advanced by display time; nothing here reaches the rules.

import { drawBill, drawCoin, type Ctx } from "@baton/art";

const TAU = Math.PI * 2;
const MAX_BITS = 72;
const MAX_FLYERS = 12;
const MAX_PUFFS = 10;

export type BitKind = "bill" | "coin";

interface Bit {
  kind: BitKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  phase: number;
  age: number;
  life: number;
  scale: number;
  gravity: number;
  drag: number;
}

export interface BitSpec {
  readonly kind: BitKind;
  readonly x: number;
  readonly y: number;
  /** Art units per second. */
  readonly vx: number;
  readonly vy: number;
  readonly scale?: number;
  readonly life?: number;
  readonly gravity?: number;
  readonly drag?: number;
}

interface Flyer {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  delay: number;
  duration: number;
  age: number;
  spin: number;
}

interface Puff {
  x: number;
  y: number;
  age: number;
  life: number;
  scale: number;
}

const easeInOut = (k: number): number => (k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) * (-2 * k + 2)) / 2);

export class ArtEffects {
  private bits: Bit[] = [];
  private flyers: Flyer[] = [];
  private puffs: Puff[] = [];
  private landed = 0;

  constructor(private readonly random: () => number) {}

  /** Coins that reached the score since the last call. */
  takeArrivals(): number {
    const n = this.landed;
    this.landed = 0;
    return n;
  }

  emit(spec: BitSpec): void {
    if (this.bits.length >= MAX_BITS) this.bits.shift();
    const r = this.random;
    const bill = spec.kind === "bill";
    this.bits.push({
      kind: spec.kind,
      x: spec.x,
      y: spec.y,
      vx: spec.vx,
      vy: spec.vy,
      rot: (r() - 0.5) * 1.2,
      spin: (r() - 0.5) * (bill ? 3 : 8),
      phase: r() * TAU,
      age: 0,
      life: spec.life ?? (bill ? 2400 : 1400),
      scale: spec.scale ?? (bill ? 0.62 : 0.7),
      gravity: spec.gravity ?? (bill ? 380 : 2600),
      drag: spec.drag ?? (bill ? 1.6 : 0.4),
    });
  }

  /** A coin that flies from (x0, y0) to (x1, y1), starting after `delay` ms. */
  fly(x0: number, y0: number, x1: number, y1: number, delay: number): void {
    if (this.flyers.length >= MAX_FLYERS) return;
    this.flyers.push({ x0, y0, x1, y1, delay, duration: 300 + this.random() * 60, age: 0, spin: this.random() * TAU });
  }

  puff(x: number, y: number, scale: number): void {
    if (this.puffs.length >= MAX_PUFFS) this.puffs.shift();
    this.puffs.push({ x, y, age: 0, life: 280, scale });
  }

  clear(): void {
    this.bits = [];
    this.flyers = [];
    this.puffs = [];
    this.landed = 0;
  }

  update(dtMs: number): void {
    if (!(dtMs > 0)) return;
    const dt = Math.min(dtMs, 100) / 1000;
    this.bits = this.bits.filter((b) => {
      b.age += dtMs;
      const keep = Math.exp(-b.drag * dt);
      b.vy = (b.vy + b.gravity * dt) * keep;
      b.vx *= keep;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
      b.phase += dt * (b.kind === "bill" ? 5 : 11);
      return b.age < b.life && b.y < 2100 && b.x > -200;
    });
    this.flyers = this.flyers.filter((f) => {
      f.age += dtMs;
      f.spin += dt * 14;
      if (f.age - f.delay < f.duration) return true;
      this.landed++;
      return false;
    });
    this.puffs = this.puffs.filter((p) => (p.age += dtMs) < p.life);
  }

  /** Falling money and the downwash: part of the world, under the camera. */
  drawWorld(ctx: Ctx): void {
    for (const p of this.puffs) drawPuff(ctx, p);
    for (const b of this.bits) {
      const fade = b.age > b.life - 300 ? Math.max(0, (b.life - b.age) / 300) : 1;
      ctx.save();
      ctx.globalAlpha *= fade;
      const sway = b.kind === "bill" ? Math.sin(b.phase * 0.6) * 0.5 : 0;
      if (b.kind === "bill") drawBill(ctx, { x: b.x, y: b.y, angle: b.rot + sway, flip: Math.cos(b.phase), scale: b.scale });
      else drawCoin(ctx, { x: b.x, y: b.y, spin: Math.cos(b.phase), scale: b.scale });
      ctx.restore();
    }
  }

  /** Coins on their way to the score: above the HUD band. */
  drawFlyers(ctx: Ctx): void {
    for (const f of this.flyers) {
      const t = (f.age - f.delay) / f.duration;
      if (t < 0) continue;
      const k = easeInOut(Math.min(1, t));
      const cx = (f.x0 + f.x1) / 2 - 120;
      const cy = Math.min(f.y0, f.y1) - 160;
      const u = 1 - k;
      const x = u * u * f.x0 + 2 * u * k * cx + k * k * f.x1;
      const y = u * u * f.y0 + 2 * u * k * cy + k * k * f.y1;
      drawCoin(ctx, { x, y, spin: Math.cos(f.spin), scale: 0.95 - 0.3 * k });
    }
  }
}

function drawPuff(ctx: Ctx, p: Puff): void {
  const k = p.age / p.life;
  const r = (50 + 90 * k) * p.scale;
  ctx.save();
  ctx.globalAlpha *= 0.75 * (1 - k);
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "round";
  ctx.lineWidth = 9 * (1 - k) * p.scale + 2;
  for (const [dy, w] of [[0, 1], [34, 0.7]] as const) {
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + dy * p.scale + 60 * k * p.scale, r * w, r * w * 0.28, 0, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}
