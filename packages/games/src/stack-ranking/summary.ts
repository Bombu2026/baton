import type { EndSummary } from "../summary";
import type { StackState } from "./rules";

export function summarizeStack(s: StackState): EndSummary {
  return {
    headline: s.over ? "Cabinet full" : "Quarter closed",
    facts: [s.rows === 1 ? "1 row filed" : `${s.rows} rows filed`, s.pieces === 1 ? "1 baton" : `${s.pieces} batons`],
  };
}
