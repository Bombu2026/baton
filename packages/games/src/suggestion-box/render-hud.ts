// HUD, start invitation and end card, in art units. The HUD reads the state only: score,
// batons left, the throw clock and the clean streak that doubles the points.

import {
  BRAND,
  CORAL,
  FONT_TEXT,
  FRAME,
  GOLD,
  INK,
  PANEL,
  drawGesture,
  drawHudBand,
  drawScore,
  drawStatPill,
  drawStreakBadge,
  inked,
  inkText,
  label,
  roundRect,
  sparkle,
  type Ctx,
} from "@baton/art";
import { THROWS } from "./rules-content";
import { STREAK_BONUS_FROM } from "./rules-score";
import { AIM_TIMEOUT_TICKS, PHASE_AIM, throwsLeft, type SuggestionState } from "./rules";

const W = 1080;
const H = 1920;
export const HUD_H = 180;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
function easeOutBack(k: number): number {
  const x = clamp01(k) - 1;
  return 1 + 2.7 * x * x * x + 1.7 * x * x;
}

export interface HudMotion {
  /** 0..1 pop of the score after a gain. */
  readonly scorePop: number;
  /** Display time, seconds. */
  readonly t: number;
}

function streakMeter(ctx: Ctx, streak: number, t: number): void {
  const x = W - 130;
  const y = HUD_H + 72;
  if (streak >= STREAK_BONUS_FROM) {
    const heat = Math.min(1, (streak - STREAK_BONUS_FROM + 1) / 4);
    ctx.save();
    ctx.translate(x, y + 10);
    ctx.scale(0.72, 0.72);
    drawStreakBadge(ctx, { x: 0, y: 0, count: 2, label: `STREAK ${streak}`, heat: 0.35 + heat * 0.65, t });
    ctx.restore();
    return;
  }
  const w = 190;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.18, 1.18);
  ctx.translate(-x, -y);
  inked(ctx, roundRect(x - w / 2, y - 30 + 6, w, 60, 30), INK, 0);
  inked(ctx, roundRect(x - w / 2, y - 30, w, 60, 30), BRAND.forestRaised, 5);
  label(ctx, "x2 IN", x - 42, y + 9, { size: 22, color: BRAND.mint, tracking: 1 });
  for (let i = 0; i < STREAK_BONUS_FROM - 1; i++) {
    const cx = x + 14 + i * 28;
    const lit = i < streak;
    const pulse = streak === STREAK_BONUS_FROM - 1 ? 1 + Math.sin(t * 10) * 0.15 : 1;
    const p = sparkle(cx, y, (lit ? 13 : 10) * (lit ? pulse : 1));
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.lineJoin = "round";
    ctx.stroke(p);
    ctx.fillStyle = lit ? GOLD.light : BRAND.forestLift;
    ctx.fill(p);
  }
  ctx.restore();
}

export function drawHud(ctx: Ctx, state: SuggestionState, m: HudMotion): void {
  drawHudBand(ctx, 0, HUD_H);
  ctx.fillStyle = INK;
  ctx.fillRect(0, HUD_H - 6, W, 6);
  const left = throwsLeft(state);
  drawStatPill(ctx, { x: 24, y: 44, w: 250, h: 92, icon: "baton", text: String(left) });
  label(ctx, `OF ${THROWS}`, 222, 102, { size: 20, color: BRAND.mint, tracking: 1 });
  const aiming = state.phase === PHASE_AIM;
  const remaining = aiming ? Math.max(0, AIM_TIMEOUT_TICKS - (state.tick - state.phaseTick)) : AIM_TIMEOUT_TICKS;
  const secs = Math.ceil(remaining / 60);
  const urgent = aiming && remaining < 120;
  const shake = urgent ? Math.sin(m.t * 40) * 3 : 0;
  drawStatPill(ctx, { x: W - 274 + shake, y: 44, w: 250, h: 92, icon: "timer", text: `${secs}s`, frac: remaining / AIM_TIMEOUT_TICKS, alert: urgent });
  drawScore(ctx, { x: W / 2, y: 150, value: state.tally.score, pop: m.scorePop });
  streakMeter(ctx, state.tally.streak, m.t);
}

/** One line on the live game, said by the CEO, with the drag gesture on the free side. */
export function drawInvite(ctx: Ctx, t: number, fade: number, head: { readonly x: number; readonly y: number }, facing: 1 | -1): void {
  if (fade <= 0) return;
  const intro = easeOutBack(t / 0.45);
  const w = 560;
  const h = 104;
  const cx = Math.max(w / 2 + 24, Math.min(W - w / 2 - 24, head.x + facing * 120));
  const cy = head.y - 150;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(head.x, head.y - 40);
  ctx.scale(intro, intro);
  ctx.translate(-head.x, -(head.y - 40));
  const bubble = roundRect(cx - w / 2, cy - h / 2, w, h, h / 2);
  const tail = new Path2D();
  tail.moveTo(head.x + facing * 30 - 26, cy + h / 2 - 6);
  tail.lineTo(head.x + facing * 6, head.y - 46);
  tail.lineTo(head.x + facing * 30 + 26, cy + h / 2 - 6);
  tail.closePath();
  ctx.save();
  ctx.translate(6, 8);
  inked(ctx, bubble, INK, 0);
  ctx.restore();
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 14;
  ctx.stroke(bubble);
  ctx.stroke(tail);
  ctx.fillStyle = FRAME.light;
  ctx.fill(bubble);
  ctx.fill(tail);
  const pulse = 1 + Math.sin(t * 5) * 0.03;
  ctx.translate(cx, cy + 14);
  ctx.scale(pulse, pulse);
  inkText(ctx, { text: "DRAG UP & LET GO!", x: 0, y: 0, size: 44, fill: PANEL.deep, line: 0, tracking: 1 });
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = fade;
  drawGesture(ctx, "swipe-up", W / 2 + facing * 230, 1760, t, 0.62);
  ctx.restore();
}

export interface EndSpec {
  readonly score: number;
  readonly cleans: number;
  readonly rims: number;
  readonly misses: number;
  readonly bestStreak: number;
}

function grade(score: number): { readonly word: string; readonly color: string } {
  if (score >= 63) return { word: "PROMOTED", color: GOLD.base };
  if (score >= 45) return { word: "EXCEEDS", color: BRAND.baton };
  if (score >= 25) return { word: "MEETS", color: PANEL.base };
  return { word: "SEE ME", color: CORAL.base };
}

/** Performance review: the score counts up, the stats land, a stamp seals it. */
export function drawEndCard(ctx: Ctx, e: EndSpec, age: number): void {
  const k = clamp01(age / 0.4);
  ctx.fillStyle = `rgba(10,28,21,${0.55 * k})`;
  ctx.fillRect(0, 0, W, H);
  const intro = easeOutBack(age / 0.45);
  const cw = 860;
  const ch = 1000;
  const top = 380;
  const cx = W / 2;
  ctx.save();
  ctx.translate(cx, top + ch / 2);
  ctx.scale(intro, intro);
  ctx.translate(-cx, -(top + ch / 2));
  inked(ctx, roundRect(cx - cw / 2 + 10, top + 16, cw, ch, 40), INK, 0);
  const body = roundRect(cx - cw / 2, top, cw, ch, 40);
  inked(ctx, body, FRAME.base, 9);
  inkText(ctx, { text: "REVIEW COMPLETE", x: cx, y: top + 116, size: 66, fill: BRAND.cream, line: 13, drop: 6, tracking: 2 });
  inked(ctx, roundRect(cx - 330, top + 160, 660, 270, 30), BRAND.forestDeep, 7);
  label(ctx, "SCORE", cx, top + 222, { size: 30, color: BRAND.mint, tracking: 5 });
  const shown = Math.round(e.score * clamp01((age - 0.3) / 0.9));
  const g = ctx.createLinearGradient(0, top + 250, 0, top + 380);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  inkText(ctx, { text: String(shown), x: cx, y: top + 384, size: 150, fill: g, line: 18, drop: 9 });
  label(ctx, "OF 63", cx + 230, top + 384, { size: 28, color: BRAND.mint, tracking: 2 });
  const rows: readonly (readonly [string, string, string])[] = [
    ["Clean throws", String(e.cleans), PANEL.deep],
    ["Rim throws", String(e.rims), PANEL.deep],
    ["Missed", String(e.misses), CORAL.deep],
    ["Best clean streak", String(e.bestStreak), PANEL.deep],
  ];
  rows.forEach(([name, value, color], i) => {
    const land = clamp01((age - 1.1 - i * 0.12) / 0.2);
    if (land <= 0) return;
    const y = top + 470 + i * 84;
    ctx.save();
    ctx.globalAlpha = land;
    ctx.translate(0, (1 - land) * 30);
    inked(ctx, roundRect(cx - 330, y, 660, 68, 18), i % 2 ? FRAME.shade : FRAME.light, 5);
    label(ctx, name, cx - 300, y + 46, { size: 32, color: INK, align: "left", weight: 700, font: FONT_TEXT });
    label(ctx, value, cx + 300, y + 47, { size: 38, color, align: "right" });
    ctx.restore();
  });
  const stamp = clamp01((age - 1.8) / 0.18);
  if (stamp > 0) {
    const { word, color } = grade(e.score);
    const s = 1 + (1 - stamp) * 1.4;
    ctx.save();
    ctx.translate(cx, top + ch - 110);
    ctx.rotate(-0.12);
    ctx.scale(s, s);
    ctx.globalAlpha = stamp;
    ctx.strokeStyle = color;
    ctx.lineWidth = 12;
    ctx.stroke(roundRect(-230, -56, 460, 112, 20));
    inkText(ctx, { text: word, x: 0, y: 26, size: 72, fill: color, line: 0, tracking: 6 });
    ctx.restore();
  }
  ctx.restore();
}

/** Coral flash ring when the throw clock is about to run out. */
export function drawClockWarning(ctx: Ctx, state: SuggestionState, t: number): void {
  if (state.phase !== PHASE_AIM) return;
  const remaining = AIM_TIMEOUT_TICKS - (state.tick - state.phaseTick);
  if (remaining >= 120) return;
  const pulse = 0.5 + 0.5 * Math.sin(t * 12);
  ctx.save();
  ctx.strokeStyle = `rgba(255,125,102,${0.25 + 0.35 * pulse})`;
  ctx.lineWidth = 26;
  ctx.strokeRect(13, HUD_H + 13, W - 26, H - HUD_H - 26);
  ctx.restore();
}
