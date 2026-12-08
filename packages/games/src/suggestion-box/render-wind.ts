// The air conditioning made visible: the vent and its ribbons, streaks of air crossing the
// room, and papers carried by the draft. Display only, driven by display time. Art units.

import { BRAND, CORAL, INK, drawAirVent, drawBill, drawStickyNote, ellipse, inked, inkText, roundRect, type Ctx } from "@baton/art";
import { WIND_MAX } from "./rules-physics";

const W = 1080;
export const VENT_X = 540;
export const VENT_Y = 246;
const STREAKS = 18;
const FLYERS = 6;

/** Deterministic per-index jitter in [0, 1). */
const jitter = (i: number, salt: number): number => {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const wrap = (v: number, span: number): number => ((v % span) + span) % span;

export function drawVent(ctx: Ctx, wind: number, t: number): void {
  drawAirVent(ctx, VENT_X, VENT_Y, wind, t);
  const level = Math.abs(wind);
  const text = wind === 0 ? "A/C OFF" : `A/C ${wind < 0 ? "‹".repeat(level) : "›".repeat(level)} ${level}`;
  const w = wind === 0 ? 170 : 150 + level * 16;
  const x = VENT_X - 170 - w;
  inked(ctx, roundRect(x, VENT_Y - 26 + 6, w, 52, 26), INK, 0);
  inked(ctx, roundRect(x, VENT_Y - 26, w, 52, 26), BRAND.forestRaised, 5);
  inkText(ctx, { text, x: x + w / 2, y: VENT_Y + 10, size: 26, fill: wind === 0 ? BRAND.cream : level === WIND_MAX ? CORAL.light : BRAND.mint, line: 0, tracking: 1 });
}

/** White strokes of air sliding across the room, faster and denser with the wind. */
export function drawStreaks(ctx: Ctx, wind: number, t: number, depth: "back" | "front"): void {
  const level = Math.abs(wind);
  const dir = Math.sign(wind);
  ctx.save();
  ctx.lineCap = "round";
  if (level === 0) {
    ctx.fillStyle = "rgba(255,250,230,0.55)";
    for (let i = 0; i < 12; i++) {
      const x = 80 + jitter(i, 1) * 920 + Math.sin(t * 0.6 + i) * 20;
      const y = 1500 - wrap(t * (18 + jitter(i, 2) * 14) + jitter(i, 3) * 1100, 1100);
      ctx.fill(ellipse(x, y, 4, 4));
    }
    ctx.restore();
    return;
  }
  const count = depth === "back" ? STREAKS : 5;
  const visible = depth === "back" ? 6 + level * 4 : 1 + level;
  for (let i = 0; i < Math.min(count, visible); i++) {
    const salt = depth === "back" ? 0 : 50;
    const speed = (260 + jitter(i, 4 + salt) * 220) * level;
    const len = 70 + level * 40 + jitter(i, 5 + salt) * 60;
    const span = W + len * 2 + 200;
    const head = wrap(jitter(i, 6 + salt) * span + t * speed, span) - len - 100;
    const x = dir > 0 ? head : W - head;
    const y = depth === "back" ? 340 + jitter(i, 7) * 1150 : 1240 + jitter(i, 8) * 260;
    const wave = Math.sin(t * 4 + i) * 10;
    const thick = depth === "back" ? 6 : 9;
    for (const [color, width, dy] of [["rgba(70,170,140,0.45)", thick + 5, 4], ["rgba(255,255,255,0.95)", thick, 0]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x - dir * len, y + wave * 0.4 + dy);
      ctx.quadraticCurveTo(x - dir * len * 0.4, y - 16 + wave + dy, x, y + dy);
      ctx.quadraticCurveTo(x + dir * 22, y + 8 + dy, x + dir * 8, y + 22 + dy);
      ctx.stroke();
      ctx.lineWidth = width * 0.6;
      ctx.beginPath();
      ctx.moveTo(x - dir * len * 0.75, y + 24 + wave * 0.3 + dy);
      ctx.lineTo(x - dir * len * 0.25, y + 20 + wave * 0.5 + dy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Sticky notes and loose bills riding the draft. Calm air leaves them on the floor. */
export function drawFlyers(ctx: Ctx, wind: number, t: number): void {
  const level = Math.abs(wind);
  if (level === 0) return;
  const dir = Math.sign(wind);
  const shown = Math.min(FLYERS, level * 2);
  for (let i = 0; i < shown; i++) {
    const speed = (150 + jitter(i, 11) * 120) * level;
    const span = W + 300;
    const along = wrap(jitter(i, 12) * span + t * speed, span) - 150;
    const x = dir > 0 ? along : W - along;
    const y = 420 + jitter(i, 13) * 980 + Math.sin(t * (2 + jitter(i, 14)) + i * 2) * 40;
    const tumble = t * (2 + level) * (jitter(i, 15) > 0.5 ? 1 : -1) + i;
    if (i % 3 === 2) drawBill(ctx, { x, y, scale: 0.7, angle: Math.sin(tumble) * 0.6, flip: Math.cos(tumble * 1.3) });
    else {
      const colors = ["gold", "mint", "coral"] as const;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(Math.max(0.2, Math.abs(Math.cos(tumble * 0.8))), 1);
      drawStickyNote(ctx, { x: 0, y: 0, scale: 0.5, angle: Math.sin(tumble) * 0.9, color: colors[i % 3] ?? "gold", mark: i % 2 ? "lines" : "check" });
      ctx.restore();
    }
  }
}
