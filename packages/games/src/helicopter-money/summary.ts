import type { EndSummary } from "../summary";
import { PHASE_CRASHED, type HeliState } from "./rules";
import { CRASH_CEILING, CRASH_FLOOR, WALL_COUNT } from "./rules-world";

export function summarizeHeli(s: HeliState): EndSummary {
  const facts = [`${s.passes} of ${WALL_COUNT} gaps`, `${s.centered} dead center`];
  if (s.phase !== PHASE_CRASHED) return { headline: s.passes === WALL_COUNT ? "Boardroom reached" : "Time up", facts };
  const headline = s.crashCause === CRASH_CEILING ? "Hit the ceiling" : s.crashCause === CRASH_FLOOR ? "Hit the floor" : "Hit a partition";
  return { headline, facts };
}
