// Floating feedback: outlined numbers and words that pop and rise, and the streak badge.

import { BRAND, CORAL, GOLD, INK } from "../palette";
import { clamp, easeOutBack, easeOutCubic } from "../geom";
import { burst, inked, inkText, roundRect, sparkle, type Ctx } from "../kit";

export type FloatTone = "gold" | "mint" | "coral" | "cream";

const FILLS: Readonly<Record<FloatTone, readonly [string, string, string]>> = {
  gold: ["#fff3c0", GOLD.base, "#e59a2a"],
  mint: [BRAND.mintBright, BRAND.baton, "#2fb36d"],
  coral: ["#ffd2c6", CORAL.base, CORAL.deep],
  cream: ["#ffffff", BRAND.cream, "#cfe0d6"],
};

export interface FloatingTextOptions {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  /** Ribbon under the text, e.g. "CENTERED". */
  readonly sub?: string;
  /** Seconds since it appeared. It pops, rises and fades within `life`. */
  readonly age: number;
  readonly life?: number;
  readonly tone?: FloatTone;
  readonly size?: number;
  /** Rays and sparkles behind a big gain. */
  readonly burst?: boolean;
}

/** "+15", "PERFECT", "MISS": outlined text that pops in, rises and fades. */
export function drawFloatingText(ctx: Ctx, o: FloatingTextOptions): void {
  const life = o.life ?? 0.9;
  const k = clamp(o.age / life, 0, 1);
  if (k >= 1) return;
  const pop = o.age < 0.18 ? easeOutBack(o.age / 0.18, 2.4) : 1;
  const rise = easeOutCubic(k) * 70;
  const fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
  const size = o.size ?? 100;
  const [top, mid, bottom] = FILLS[o.tone ?? "gold"];
  ctx.save();
  ctx.globalAlpha *= fade;
  ctx.translate(o.x, o.y - rise);
  ctx.rotate(-0.06);
  ctx.scale(Math.max(0.01, pop), Math.max(0.01, pop));
  if (o.burst) {
    ctx.save();
    ctx.globalAlpha *= 0.5;
    ctx.rotate(o.age * 0.8);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.fillStyle = i % 2 ? "rgba(242,193,78,0.6)" : "#ffffff";
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.2);
      ctx.lineTo(Math.cos(a - 0.12) * size * 1.6, -size * 0.2 + Math.sin(a - 0.12) * size * 1.1);
      ctx.lineTo(Math.cos(a + 0.12) * size * 1.6, -size * 0.2 + Math.sin(a + 0.12) * size * 1.1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  const g = ctx.createLinearGradient(0, -size * 0.8, 0, 0);
  g.addColorStop(0, top);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, bottom);
  inkText(ctx, { text: o.text, x: 0, y: 0, size, fill: g, line: size * 0.16, drop: size * 0.08 });
  if (o.sub) {
    const w = Math.max(200, o.sub.length * size * 0.24 + 60);
    const rib = new Path2D();
    rib.moveTo(-w / 2, 18);
    rib.lineTo(w / 2, 18);
    rib.lineTo(w / 2 - 14, 42);
    rib.lineTo(w / 2, 66);
    rib.lineTo(-w / 2, 66);
    rib.lineTo(-w / 2 + 14, 42);
    rib.closePath();
    ctx.save();
    ctx.translate(0, 6);
    inked(ctx, rib, INK, 0);
    ctx.restore();
    inked(ctx, rib, o.tone === "coral" ? CORAL.light : BRAND.baton, 6);
    inkText(ctx, { text: o.sub, x: 0, y: 54, size: 30, fill: BRAND.forest, line: 0, tracking: 3 });
  }
  if (o.burst) {
    for (const [x, y, r, gold] of [[-size * 1.2, -size * 0.7, 22, true], [size * 1.1, -size * 0.95, 16, true], [size * 1.4, -size * 0.3, 12, false]] as const) {
      const p = sparkle(x, y, r);
      if (gold) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 5;
        ctx.stroke(p);
        ctx.fillStyle = GOLD.light;
      } else ctx.fillStyle = "#ffffff";
      ctx.fill(p);
    }
  }
  ctx.restore();
}

export interface StreakOptions {
  /** Centre of the badge. */
  readonly x: number;
  readonly y: number;
  readonly count: number;
  readonly label?: string;
  /** 0..1: how hot the streak is (grows the flames). */
  readonly heat?: number;
  readonly t?: number;
}

/** Streak badge: a gold rosette with flames that grow with the heat. */
export function drawStreakBadge(ctx: Ctx, o: StreakOptions): void {
  const heat = clamp(o.heat ?? Math.min(1, o.count / 8), 0, 1);
  const t = o.t ?? 0;
  ctx.save();
  ctx.translate(o.x, o.y);
  if (heat > 0) {
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i - 3) * 0.32;
      const len = 70 + heat * 50 + Math.sin(t * 12 + i * 1.7) * 10 * heat;
      const flame = new Path2D();
      flame.moveTo(Math.cos(a - 0.22) * 46, Math.sin(a - 0.22) * 46);
      flame.quadraticCurveTo(Math.cos(a) * len * 0.9, Math.sin(a) * len * 0.9 - 6, Math.cos(a) * len, Math.sin(a) * len);
      flame.quadraticCurveTo(Math.cos(a + 0.1) * len * 0.7, Math.sin(a + 0.1) * len * 0.7, Math.cos(a + 0.22) * 46, Math.sin(a + 0.22) * 46);
      flame.closePath();
      inked(ctx, flame, i % 2 ? CORAL.base : GOLD.base, 5);
    }
  }
  inked(ctx, burst(0, 0, 66, 14, 0.86, t * 0.5), GOLD.shade, 7);
  inked(ctx, burst(0, 0, 54, 14, 0.9, t * 0.5), GOLD.base, 0);
  const g = ctx.createLinearGradient(0, -40, 0, 40);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  inkText(ctx, { text: `x${o.count}`, x: 0, y: 16, size: 48, fill: g, line: 10, drop: 4 });
  const w = 150;
  inked(ctx, roundRect(-w / 2, 46, w, 40, 12), BRAND.forestRaised, 6);
  inkText(ctx, { text: o.label ?? "STREAK", x: 0, y: 75, size: 22, fill: BRAND.mint, line: 0, tracking: 3 });
  ctx.restore();
}
