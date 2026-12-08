import { BRAND, CORAL, FRAME, GOLD, INK, inked, inkText, label, roundRect, sparkle, type Ctx } from "@baton/art";
import { ART_H, ART_W, CELL, GRID_H, GRID_Y } from "./render-layout";
import { backOut, cubicOut } from "./render-track";
import { LINE_SCORES } from "./rules";

const FILED_LABELS: readonly string[] = ["", "FILED", "DOUBLE FILED", "TRIPLE FILED", "QUADRUPLE FILED"];
export const STAMP_MS = 1150;
const STAMP_IN_MS = 130;
const BANNER_MS = 1500;

export function filedLabel(count: number): string {
  return FILED_LABELS[count] ?? "";
}

function rays(ctx: Ctx, r: number, spin: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  const glow = ctx.createRadialGradient(0, -20, 10, 0, -20, r);
  glow.addColorStop(0, "rgba(255,240,184,0.9)");
  glow.addColorStop(0.45, "rgba(242,193,78,0.35)");
  glow.addColorStop(1, "rgba(242,193,78,0)");
  ctx.rotate(spin);
  ctx.fillStyle = glow;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(Math.cos(a - 0.09) * r, -20 + Math.sin(a - 0.09) * r);
    ctx.lineTo(Math.cos(a + 0.09) * r, -20 + Math.sin(a + 0.09) * r);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * The rubber stamp of a filing: "+300" in gold over a "DOUBLE FILED" stamp, slammed onto
 * the cabinet near the filed rows. `ageMs` runs from the slam.
 */
export function drawFiledStamp(ctx: Ctx, count: number, mask: number, ageMs: number, stackTop: number): void {
  if (count <= 0 || ageMs < 0 || ageMs >= STAMP_MS) return;
  let top = 14;
  for (let r = 0; r < 14; r++) if ((mask >> r) & 1) top = Math.min(top, r);
  const row = Math.min(top, stackTop) - 1.4;
  const y = Math.max(GRID_Y + CELL * 3.4, Math.min(GRID_Y + GRID_H - CELL * 2.6, GRID_Y + row * CELL));
  const k = ageMs < STAMP_IN_MS ? 2.3 - 1.3 * cubicOut(ageMs / STAMP_IN_MS) : 1;
  const fade = ageMs > STAMP_MS - 300 ? (STAMP_MS - ageMs) / 300 : 1;
  const rise = ageMs > STAMP_MS - 400 ? ((ageMs - (STAMP_MS - 400)) / 400) * 60 : 0;
  const big = count >= 2;
  const text = filedLabel(count);
  ctx.save();
  ctx.globalAlpha = Math.max(0, fade) * Math.min(1, ageMs / 50 + 0.2);
  ctx.translate(ART_W / 2 - 60, y - rise);
  if (big) rays(ctx, 260 + 60 * count, ageMs / 900, 0.5 * Math.min(1, ageMs / 120));
  ctx.rotate(-0.08);
  ctx.scale(k, k);
  const size = count >= 4 ? 52 : count >= 2 ? 50 : 54;
  ctx.font = `800 ${size}px Manrope, sans-serif`;
  const w = Math.max(300, ctx.measureText(text).width + size * text.length * 0.08 + 90);
  inked(ctx, roundRect(-w / 2 + 8, 14, w, 104, 18), INK, 0);
  inked(ctx, roundRect(-w / 2, 0, w, 104, 18), FRAME.light, 9);
  ctx.strokeStyle = CORAL.base;
  ctx.lineWidth = 6;
  ctx.stroke(roundRect(-w / 2 + 14, 14, w - 28, 76, 10));
  label(ctx, text, 0, 70, { size, color: CORAL.deep, tracking: 3 });
  const g = ctx.createLinearGradient(0, -130, 0, -30);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  const pop = ageMs < 220 ? backOut(Math.min(1, ageMs / 220), 2.6) : 1;
  ctx.save();
  ctx.translate(0, -26);
  ctx.scale(pop, pop);
  inkText(ctx, { text: `+${LINE_SCORES[count] ?? 0}`, x: 0, y: 0, size: big ? 118 : 96, fill: g, line: 17, drop: 8 });
  ctx.restore();
  if (big) {
    for (const [sx, sy, r] of [[-w / 2 - 30, -90, 30], [w / 2 + 24, -60, 22], [w / 2 - 10, 140, 18]] as const) {
      const p = sparkle(sx, sy, r);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.stroke(p);
      ctx.fillStyle = GOLD.light;
      ctx.fill(p);
    }
  }
  ctx.restore();
}

const QUARTER_LINES: readonly string[] = ["", "", "Q2 · PICK UP THE PACE", "Q3 · FASTER FILING", "Q4 · CRUNCH TIME"];

/** Ribbon across the cabinet when a new quarter speeds the batons up. */
export function drawQuarterBanner(ctx: Ctx, quarter: number, ageMs: number): void {
  if (ageMs < 0 || ageMs >= BANNER_MS) return;
  const text = QUARTER_LINES[quarter] ?? "";
  if (text === "") return;
  const enter = Math.min(1, ageMs / 260);
  const exit = ageMs > BANNER_MS - 280 ? (ageMs - (BANNER_MS - 280)) / 280 : 0;
  const x = ART_W / 2 + (1 - cubicOut(enter)) * -ART_W + exit * exit * ART_W;
  const y = GRID_Y + CELL * 4.6;
  ctx.save();
  ctx.translate(x - 50, y);
  ctx.rotate(-0.05);
  const w = 900;
  const rib = new Path2D();
  rib.moveTo(-w / 2, 0);
  rib.lineTo(w / 2, 0);
  rib.lineTo(w / 2 - 34, 50);
  rib.lineTo(w / 2, 100);
  rib.lineTo(-w / 2, 100);
  rib.lineTo(-w / 2 + 34, 50);
  rib.closePath();
  ctx.save();
  ctx.translate(0, 10);
  inked(ctx, rib, INK, 0);
  ctx.restore();
  inked(ctx, rib, quarter === 4 ? CORAL.base : BRAND.baton, 9);
  inkText(ctx, { text, x: 0, y: 68, size: 50, fill: quarter === 4 ? "#ffffff" : BRAND.forest, line: quarter === 4 ? 10 : 0, tracking: 3 });
  ctx.restore();
}

/** Coral pulse at the screen edge on each of the last seconds, stronger as they run out. */
export function drawRush(ctx: Ctx, secondsLeft: number, beat: number): void {
  if (secondsLeft > 10 || secondsLeft <= 0 || beat <= 0) return;
  const k = (0.18 + 0.32 * (1 - (secondsLeft - 1) / 9)) * beat;
  const g = ctx.createRadialGradient(ART_W / 2, ART_H / 2, ART_H * 0.32, ART_W / 2, ART_H / 2, ART_H * 0.62);
  g.addColorStop(0, "rgba(255,107,94,0)");
  g.addColorStop(1, `rgba(232,92,74,${k})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ART_W, ART_H);
  if (secondsLeft <= 5) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, beat * 1.6);
    const s = 1 + 0.35 * (1 - beat) * (1 - beat) + 0.25 * Math.max(0, beat - 0.8) * 5;
    ctx.translate(ART_W / 2 - 60, GRID_Y + GRID_H * 0.46);
    ctx.scale(s, s);
    const g = ctx.createLinearGradient(0, -230, 0, 0);
    g.addColorStop(0, "#ffd2c6");
    g.addColorStop(1, CORAL.base);
    inkText(ctx, { text: String(secondsLeft), x: 0, y: 0, size: 280, fill: g, line: 26, drop: 14 });
    ctx.restore();
  }
}
