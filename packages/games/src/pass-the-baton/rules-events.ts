import type { InputEvent } from "@baton/engine";
import { CLOCK_TICKS, HANDOFF_PAUSE_TICKS, LEAD_IN_TICKS, MISS_PENALTY_TICKS } from "./rules";
import { dealLegs, PASSES, type Legs } from "./rules-content";
import { GRADE, gradeOf, passPoints, TAP } from "./rules-scoring";

export interface EventVerdict {
  readonly score: number;
  readonly passes: number;
  readonly penaltyTicks: number;
  readonly grades: readonly number[];
}

interface Leg {
  readonly ideal: number;
  readonly halfWidth: number;
}

interface Outcome {
  readonly at: number;
  readonly error: number;
  readonly consumed: number;
}

function judgeLeg(leg: Leg, taps: readonly number[], from: number, clockEnd: number): Outcome | null {
  const deadline = leg.ideal + leg.halfWidth;
  const tap = taps[from];
  if (tap !== undefined && tap <= deadline) {
    return tap < clockEnd ? { at: tap, error: tap - leg.ideal, consumed: from + 1 } : null;
  }
  return deadline < clockEnd ? { at: deadline + 1, error: leg.halfWidth + 1, consumed: from } : null;
}

function record(verdict: EventVerdict, legs: Legs, outcome: Outcome): EventVerdict {
  const width = legs.halfWidths[verdict.passes] ?? 0;
  const grade = gradeOf(outcome.error, width);
  return {
    score: verdict.score + passPoints(outcome.error, width),
    passes: verdict.passes + 1,
    penaltyTicks: verdict.penaltyTicks + (grade === GRADE.DROPPED ? MISS_PENALTY_TICKS : 0),
    grades: verdict.grades.map((g, i) => (i === verdict.passes ? grade : g)),
  };
}

// Event-driven replay: jumps from tap to tap instead of stepping 60 times a second.
// Each leg costs O(1) because the runner's position is a closed form of the tick.
// It must agree with the tick-by-tick rules on every valid input list (see the fuzz test).
export function judgeEvents(seed: Uint8Array, events: readonly InputEvent[]): EventVerdict {
  const legs = dealLegs(seed);
  const taps = events.filter((e) => e.code === TAP).map((e) => e.tick);
  let verdict: EventVerdict = { score: 0, passes: 0, penaltyTicks: 0, grades: Array.from({ length: PASSES }, () => GRADE.NONE) };
  let legStart = LEAD_IN_TICKS;
  let next = 0;
  while (verdict.passes < PASSES) {
    while (next < taps.length && taps[next]! < legStart) next++;
    const leg = { ideal: legStart + (legs.approaches[verdict.passes] ?? 0), halfWidth: legs.halfWidths[verdict.passes] ?? 0 };
    const outcome = judgeLeg(leg, taps, next, CLOCK_TICKS - verdict.penaltyTicks);
    if (outcome === null) break;
    verdict = record(verdict, legs, outcome);
    legStart = outcome.at + HANDOFF_PAUSE_TICKS;
    next = outcome.consumed;
  }
  return verdict;
}
