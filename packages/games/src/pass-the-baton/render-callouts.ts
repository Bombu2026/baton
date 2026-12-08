// Words on screen: the grade of each handoff where it happened, the one-line invitation
// laid on the live game before the first handoff, and the end card. Art units.

import { BRAND, INK, clamp, drawEndCard, drawFloatingText, drawPointerHand, inked, inkText, roundRect, type Ctx, type FloatTone } from "@baton/art";
import { remainingTicks, TICK_RATE, type PassState } from "./rules";
import { PASSES } from "./rules-content";
import { GRADE, PERFECT_POINTS } from "./rules-scoring";
import { lastGrade } from "./render-hud";

const CALLOUT_Y = 905;
const CALLOUT_LIFE = 1.05;
const TICKS_PER_SECOND = 60;

interface Callout {
  readonly text: string;
  readonly tone: FloatTone;
  readonly size: number;
  readonly burst: boolean;
}

function calloutOf(state: PassState): Callout | null {
  const grade = lastGrade(state);
  const heat = state.streak >= 5;
  switch (grade) {
    case GRADE.PERFECT:
      return { text: "PERFECT", tone: "mint", size: 128, burst: true };
    case GRADE.GOOD:
      return { text: "GOOD", tone: heat ? "gold" : "cream", size: 112, burst: heat };
    case GRADE.EARLY:
      return { text: "EARLY", tone: "gold", size: 100, burst: false };
    case GRADE.LATE:
      return { text: "LATE", tone: "gold", size: 100, burst: false };
    case GRADE.DROPPED:
      return { text: "DROPPED", tone: "coral", size: 112, burst: false };
    default:
      return null;
  }
}

/** The grade pops where the baton changed hands (screen x), then rises and fades. */
export function drawCallout(ctx: Ctx, state: PassState, since: number, x: number): void {
  const c = calloutOf(state);
  if (c === null) return;
  const age = since / TICKS_PER_SECOND;
  if (age >= CALLOUT_LIFE) return;
  const dropped = lastGrade(state) === GRADE.DROPPED;
  const sub = dropped ? (state.lastError < 0 ? "TOO EARLY" : "TOO LATE") : `+${state.lastPoints}`;
  const cx = clamp(x, 300, 780);
  drawFloatingText(ctx, { x: cx, y: CALLOUT_Y, text: c.text, sub, age, life: CALLOUT_LIFE, tone: c.tone, size: c.size, burst: c.burst });
}

/** One line on the live game: what to do. Fades once the first handoff is done. */
export function drawInvite(ctx: Ctx, alpha: number, t: number): void {
  if (alpha <= 0.01) return;
  const w = 900;
  const h = 108;
  const x = 540 - w / 2;
  const y = 590 + Math.sin(t * 2.4) * 6;
  ctx.save();
  ctx.globalAlpha = alpha;
  inked(ctx, roundRect(x + 8, y + 12, w, h, 54), INK, 0);
  inked(ctx, roundRect(x, y, w, h, 54), BRAND.cream, 8);
  inked(ctx, roundRect(x + 122, y + 18, 150, h - 36, 36), BRAND.baton, 6);
  inkText(ctx, { text: "TAP", x: x + 197, y: y + 70, size: 46, fill: BRAND.forest, line: 0, tracking: 3 });
  inkText(ctx, { text: "when the baton hits the line", x: x + 296, y: y + 68, size: 40, fill: INK, line: 0, align: "left", weight: 700 });
  const press = t % 1.2 < 0.18 ? 1 : 0;
  drawPointerHand(ctx, x + 60, y + 32 + press * 6, 0.42, press);
  ctx.restore();
}

export interface EndView {
  readonly state: PassState;
  /** Seconds since the card started to show. */
  readonly t: number;
  readonly timeUp: boolean;
}

export function drawFinalCard(ctx: Ctx, v: EndView): void {
  const { state } = v;
  const perfects = state.grades.filter((g) => g === GRADE.PERFECT).length;
  const drops = state.grades.filter((g) => g === GRADE.DROPPED).length;
  const flawless = state.score === PASSES * PERFECT_POINTS;
  drawEndCard(ctx, {
    width: 1080,
    height: 1920,
    title: v.timeUp ? "TIME'S UP" : "SHIFT COMPLETE",
    score: state.score,
    stats: [
      ["Perfect handoffs", `${perfects}/${PASSES}`],
      ["Best streak", String(state.bestStreak)],
      ["Dropped batons", String(drops)],
      ["Clock left", `${(Math.max(0, remainingTicks(state)) / TICK_RATE).toFixed(1)} s`],
    ],
    ...(flawless ? { badge: "FLAWLESS" } : perfects >= 12 ? { badge: "TEAM MVP" } : {}),
    t: v.t,
    cta: "TAP TO RUN AGAIN",
  });
}
