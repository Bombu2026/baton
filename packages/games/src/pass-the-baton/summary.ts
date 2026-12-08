import type { EndSummary } from "../summary";
import { type PassState } from "./rules";
import { PASSES } from "./rules-content";
import { GRADE } from "./rules-scoring";

export function summarizePass(s: PassState): EndSummary {
  const perfects = s.grades.filter((g) => g === GRADE.PERFECT).length;
  const drops = s.grades.filter((g) => g === GRADE.DROPPED).length;
  return {
    headline: s.pass >= PASSES ? "Shift complete" : "Time's up",
    facts: [`${perfects} of ${PASSES} perfect`, `best streak ${s.bestStreak}`, drops === 1 ? "1 drop" : `${drops} drops`],
  };
}
