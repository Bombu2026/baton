import { clamp01, ease, lerp } from "./ease";
import type { JuicePalette } from "./palette";

export interface SequenceStyle {
  readonly palette: JuicePalette;
  readonly font: string;
  readonly width: number;
  readonly height: number;
  readonly reducedMotion: boolean;
}

const TAU = Math.PI * 2;

// ---- Countdown: 3, 2, 1, GO ----

export const COUNTDOWN_STEP_MS = 800;
export const COUNTDOWN_LABELS = ["3", "2", "1", "GO"] as const;
export type CountdownLabel = (typeof COUNTDOWN_LABELS)[number];
const GO_SHARE = 0.75;
const GO_INDEX = 3;
export const COUNTDOWN_TOTAL_MS = GO_INDEX * COUNTDOWN_STEP_MS + COUNTDOWN_STEP_MS * GO_SHARE;

export interface CountdownPose {
  readonly index: number;
  readonly label: CountdownLabel;
  /** Progress through the current step, 0 to 1. */
  readonly t: number;
  readonly done: boolean;
}

export function countdownAt(elapsedMs: number, stepMs = COUNTDOWN_STEP_MS): CountdownPose {
  const e = elapsedMs > 0 ? elapsedMs : 0;
  const index = Math.min(GO_INDEX, Math.floor(e / stepMs));
  const length = index < GO_INDEX ? stepMs : stepMs * GO_SHARE;
  const t = (e - index * stepMs) / length;
  return { index, label: COUNTDOWN_LABELS[index]!, t: clamp01(t), done: t >= 1 && index === GO_INDEX };
}

/** Index of the latest step that started in (prevMs, nowMs], or -1. Plays each beep once. */
export function countdownCue(prevMs: number, nowMs: number, stepMs = COUNTDOWN_STEP_MS): number {
  for (let index = GO_INDEX; index >= 0; index--) {
    const start = index * stepMs;
    if (prevMs < start && start <= nowMs) return index;
  }
  return -1;
}

export function drawCountdown(ctx: CanvasRenderingContext2D, elapsedMs: number, style: SequenceStyle): void {
  const pose = countdownAt(elapsedMs);
  if (pose.done) return;
  const go = pose.index === GO_INDEX;
  const pop = style.reducedMotion ? 1 : lerp(go ? 2.2 : 1.8, 1, ease.outBack(pose.t / 0.3));
  const alpha = pose.t < 0.75 ? 1 : 1 - (pose.t - 0.75) / 0.25;
  const size = go ? 112 : 148;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(style.width / 2, style.height * 0.42);
  ctx.strokeStyle = go ? style.palette.perfect : style.palette.great;
  ctx.lineWidth = 6 * (1 - pose.t);
  ctx.beginPath();
  ctx.arc(0, 0, 70 + 90 * ease.outCubic(pose.t), 0, TAU);
  ctx.stroke();
  ctx.scale(pop, pop);
  ctx.font = `900 ${size}px ${style.font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 16;
  ctx.strokeStyle = style.palette.outline;
  ctx.strokeText(pose.label, 0, 0);
  ctx.fillStyle = go ? style.palette.perfect : style.palette.text;
  ctx.fillText(pose.label, 0, 0);
  ctx.restore();
}

// ---- Streak banner ----

export const BANNER_ENTER_MS = 220;
export const BANNER_EXIT_MS = 240;
export const BANNER_HOLD_MS = 700;

export interface BannerPose {
  /** Horizontal offset in screen widths: -1 off left, 0 centred, 1 off right. */
  readonly x: number;
  readonly alpha: number;
  readonly done: boolean;
}

export function bannerPose(ageMs: number, holdMs = BANNER_HOLD_MS): BannerPose {
  if (ageMs < BANNER_ENTER_MS) return { x: lerp(-1, 0, ease.outCubic(ageMs / BANNER_ENTER_MS)), alpha: 1, done: false };
  if (ageMs < BANNER_ENTER_MS + holdMs) return { x: 0, alpha: 1, done: false };
  const p = (ageMs - BANNER_ENTER_MS - holdMs) / BANNER_EXIT_MS;
  if (p < 1) return { x: ease.inCubic(p), alpha: 1 - p * p, done: false };
  return { x: 1, alpha: 0, done: true };
}

export function drawBanner(ctx: CanvasRenderingContext2D, text: string, color: string, ageMs: number, holdMs: number, style: SequenceStyle): void {
  const pose = bannerPose(ageMs, holdMs);
  if (pose.done) return;
  const { width: w } = style;
  const half = 30;
  const pulse = style.reducedMotion ? 1 : 1 + 0.05 * Math.sin(ageMs / 60) * Math.max(0, 1 - ageMs / 600);
  ctx.save();
  ctx.globalAlpha = pose.alpha;
  ctx.translate(w / 2 + pose.x * w * 1.2, style.height * 0.27);
  ctx.rotate(-0.07);
  ctx.fillStyle = style.palette.outline;
  ctx.fillRect(-w, -half - 6, 2 * w, 2 * half + 12);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-w * 0.62, -half);
  ctx.lineTo(w * 0.62, -half);
  ctx.lineTo(w * 0.56, half);
  ctx.lineTo(-w * 0.68, half);
  ctx.closePath();
  ctx.fill();
  ctx.scale(pulse, pulse);
  ctx.font = `900 30px ${style.font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = style.palette.bannerText;
  ctx.fillText(text, 0, 2);
  ctx.restore();
}

// ---- Entry and exit transitions ----

export type TransitionDirection = "in" | "out";

/** How much of the screen is covered, 0 to 1. An entry uncovers, an exit covers. */
export function transitionCover(direction: TransitionDirection, t: number): number {
  const p = ease.inOutCubic(t);
  return direction === "in" ? 1 - p : p;
}

export function drawTransition(ctx: CanvasRenderingContext2D, cover: number, style: SequenceStyle): void {
  if (!(cover > 0.001)) return;
  const { width: w, height: h } = style;
  ctx.save();
  ctx.fillStyle = style.palette.curtain;
  if (cover >= 0.999) {
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }
  const radius = (1 - cover) * Math.hypot(w, h) * 0.5;
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.arc(w / 2, h / 2, radius, 0, TAU, true);
  ctx.fill("evenodd");
  ctx.strokeStyle = style.palette.outline;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, radius, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

// ---- End screen with a score that counts up ----

export interface EndScreenSpec {
  readonly title: string;
  readonly score: number;
  readonly subtitle?: string;
  readonly label?: string;
  readonly won?: boolean;
}

export const END_CARD_MS = 260;
export const END_COUNT_DELAY_MS = 350;
export const END_COUNT_MS = 1200;
export const END_COUNT_END_MS = END_COUNT_DELAY_MS + END_COUNT_MS;
export const END_SCORE_Y = 330;
const LAND_POP_MS = 260;

export function countUpValue(target: number, elapsedMs: number, durationMs: number): number {
  if (!(durationMs > 0) || elapsedMs >= durationMs) return Math.round(target);
  if (!(elapsedMs > 0)) return 0;
  return Math.round(target * ease.outCubic(elapsedMs / durationMs));
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function centred(ctx: CanvasRenderingContext2D, text: string, y: number, font: string, color: string): void {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.fillText(text, 0, y);
}

export function drawEndScreen(ctx: CanvasRenderingContext2D, spec: EndScreenSpec, elapsedMs: number, style: SequenceStyle): void {
  const { width: w, height: h, palette, font } = style;
  const cardIn = clamp01(elapsedMs / END_CARD_MS);
  const pop = style.reducedMotion ? 1 : lerp(0.85, 1, ease.outBack(cardIn));
  const sinceLand = elapsedMs - END_COUNT_END_MS;
  const land = style.reducedMotion || sinceLand < 0 ? 1 : lerp(1.18, 1, ease.outCubic(sinceLand / LAND_POP_MS));
  ctx.save();
  ctx.globalAlpha = 0.7 * clamp01(elapsedMs / 200);
  ctx.fillStyle = palette.overlay;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = cardIn;
  ctx.translate(w / 2, h / 2);
  ctx.scale(pop, pop);
  ctx.translate(0, -h / 2);
  roundedRect(ctx, -w / 2 + 28, 190, w - 56, 250, 14);
  ctx.fillStyle = palette.panel;
  ctx.fill();
  ctx.strokeStyle = spec.won === true ? palette.perfect : palette.great;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  centred(ctx, spec.title, 232, `800 26px ${font}`, palette.great);
  centred(ctx, spec.label ?? "FINAL SCORE", 274, `700 12px ${font}`, palette.ring);
  ctx.save();
  ctx.translate(0, END_SCORE_Y);
  ctx.scale(land, land);
  centred(ctx, String(countUpValue(spec.score, elapsedMs - END_COUNT_DELAY_MS, END_COUNT_MS)), 0, `900 64px ${font}`, palette.perfect);
  ctx.restore();
  if (spec.subtitle !== undefined) centred(ctx, spec.subtitle, 398, `500 15px ${font}`, palette.text);
  ctx.restore();
}
