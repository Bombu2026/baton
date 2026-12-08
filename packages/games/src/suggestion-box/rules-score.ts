import { OUTCOME_CLEAN, OUTCOME_RIM, type Outcome } from "./rules-physics";

export const CLEAN_POINTS = 3;
export const RIM_POINTS = 2;
export const STREAK_BONUS_FROM = 4;
export const STREAK_FACTOR = 2;
// 3 + 3 + 3 for the first clean throws, then 9 doubled clean throws at 6: 63.
export const MAX_SCORE = 63;

export interface Tally {
  readonly score: number;
  readonly streak: number;
  readonly cleans: number;
  readonly rims: number;
  readonly misses: number;
}

export const EMPTY_TALLY: Tally = Object.freeze({ score: 0, streak: 0, cleans: 0, rims: 0, misses: 0 });

export function applyOutcome(tally: Tally, outcome: Outcome): { readonly tally: Tally; readonly points: number } {
  if (outcome === OUTCOME_CLEAN) {
    const streak = tally.streak + 1;
    const points = streak >= STREAK_BONUS_FROM ? CLEAN_POINTS * STREAK_FACTOR : CLEAN_POINTS;
    return { tally: { ...tally, score: tally.score + points, streak, cleans: tally.cleans + 1 }, points };
  }
  if (outcome === OUTCOME_RIM) {
    return { tally: { ...tally, score: tally.score + RIM_POINTS, streak: 0, rims: tally.rims + 1 }, points: RIM_POINTS };
  }
  return { tally: { ...tally, streak: 0, misses: tally.misses + 1 }, points: 0 };
}
