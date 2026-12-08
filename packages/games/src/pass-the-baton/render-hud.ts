// The HUD in the kit's style: the dark band with the handoff count, the gold score and the
// stopwatch, a row of 24 pips (one per handoff, coloured by its grade), the streak badge.
// Art units.

import { BRAND, CORAL, GOLD, INK, clamp, drawHudBand, drawHudIcon, drawScore, drawStatPill, drawStreakBadge, easeOutBack, ellipse, inked, inkText, roundRect, type Ctx } from "@baton/art";
import { CLOCK_TICKS, remainingTicks, TICK_RATE, type PassState } from "./rules";
import { PASSES } from "./rules-content";
import { GRADE } from "./rules-scoring";

export const HUD_BOTTOM = 190;
const BAND_TOP = 1818;
const PIPS_Y = 1872;
const PIP_GAP = 27;
const PIP_R = 10;
const STREAK_X = 950;
const STREAK_Y = 300;
const ALERT_TICKS = 10 * TICK_RATE;
const POP_TICKS = 14;
export const PENALTY_TICKS = 54;

export const lastGrade = (state: PassState): number => (state.pass > 0 ? (state.grades[state.pass - 1] ?? GRADE.NONE) : GRADE.NONE);

/** Ticks since the last handoff ended (Infinity before the first). */
export const sinceResolution = (state: PassState, T: number): number =>
  state.lastResolvedAt < 0 ? Number.POSITIVE_INFINITY : T - state.lastResolvedAt;

const formatSeconds = (ticks: number): string => (Math.max(0, ticks) / TICK_RATE).toFixed(1);

const PIP_FILL: Readonly<Record<number, string>> = {
  [GRADE.PERFECT]: GOLD.base,
  [GRADE.GOOD]: BRAND.baton,
  [GRADE.EARLY]: BRAND.cream,
  [GRADE.LATE]: BRAND.cream,
  [GRADE.DROPPED]: CORAL.base,
};

/** Bottom band: the baton's journey from the mailroom to the boardroom, one pip per handoff. */
function drawJourney(ctx: Ctx, state: PassState, since: number, t: number): void {
  drawHudBand(ctx, BAND_TOP, 1920);
  ctx.fillStyle = INK;
  ctx.fillRect(0, BAND_TOP, 1080, 6);
  inkText(ctx, { text: "MAILROOM", x: 30, y: PIPS_Y + 8, size: 22, fill: BRAND.mint, line: 0, align: "left", tracking: 2 });
  inkText(ctx, { text: "BOARDROOM", x: 1050, y: PIPS_Y + 8, size: 22, fill: BRAND.mint, line: 0, align: "right", tracking: 2 });
  const x0 = 540 - ((PASSES - 1) * PIP_GAP) / 2;
  inked(ctx, roundRect(x0 - 22, PIPS_Y - 18, (PASSES - 1) * PIP_GAP + 44, 36, 18), BRAND.forestRaised, 5);
  for (let i = 0; i < PASSES; i++) {
    const x = x0 + i * PIP_GAP;
    const grade = state.grades[i] ?? GRADE.NONE;
    if (grade === GRADE.NONE) {
      const current = i === state.pass;
      const r = current ? PIP_R * (1 + 0.18 * Math.sin(t * 8)) : PIP_R * 0.5;
      inked(ctx, ellipse(x, PIPS_Y, r, r), current ? BRAND.mint : BRAND.forestLift, current ? 4 : 0);
      if (current) drawHudIcon(ctx, "baton", x + 4, PIPS_Y - 46, 1);
      continue;
    }
    const fresh = i === state.pass - 1 ? clamp(since / 10, 0, 1) : 1;
    const r = Math.max(1, PIP_R * easeOutBack(fresh, 3));
    inked(ctx, ellipse(x, PIPS_Y, r, r), PIP_FILL[grade] ?? BRAND.cream, 4);
    if (grade === GRADE.DROPPED) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(x - 5, PIPS_Y - 5);
      ctx.lineTo(x + 5, PIPS_Y + 5);
      ctx.moveTo(x + 5, PIPS_Y - 5);
      ctx.lineTo(x - 5, PIPS_Y + 5);
      ctx.stroke();
    }
  }
}

export interface HudView {
  readonly state: PassState;
  readonly T: number;
  readonly t: number;
}

export function drawHud(ctx: Ctx, v: HudView): void {
  const { state } = v;
  const since = sinceResolution(state, v.T);
  const grade = lastGrade(state);
  drawHudBand(ctx, 0, HUD_BOTTOM);
  ctx.fillStyle = INK;
  ctx.fillRect(0, HUD_BOTTOM - 6, 1080, 6);
  drawStatPill(ctx, { x: 34, y: 50, icon: "baton", text: `${Math.min(state.pass + 1, PASSES)}/${PASSES}` });
  const pop = grade !== GRADE.DROPPED && state.lastPoints > 0 ? clamp(1 - since / POP_TICKS, 0, 1) : 0;
  drawScore(ctx, { x: 540, y: 160, value: state.score, pop });
  const left = remainingTicks(state);
  const penalised = grade === GRADE.DROPPED && since < PENALTY_TICKS;
  drawStatPill(ctx, { x: 766, y: 50, icon: "timer", text: formatSeconds(left), frac: left / CLOCK_TICKS, alert: penalised || left < ALERT_TICKS });
  if (penalised) {
    const k = since / PENALTY_TICKS;
    ctx.save();
    ctx.globalAlpha = 1 - k * k;
    inkText(ctx, { text: "-1 s", x: 905, y: 262 + k * 60, size: 54, fill: CORAL.light, line: 10, drop: 5 });
    ctx.restore();
  }
  drawJourney(ctx, state, since, v.t);
  if (state.streak >= 2) {
    const fresh = since < 12 && grade !== GRADE.DROPPED ? 1 + 0.25 * (1 - since / 12) : 1;
    ctx.save();
    ctx.translate(STREAK_X, STREAK_Y);
    ctx.scale(fresh, fresh);
    drawStreakBadge(ctx, { x: 0, y: 0, count: state.streak, t: v.t, heat: Math.min(1, state.streak / 10) });
    ctx.restore();
  }
}
