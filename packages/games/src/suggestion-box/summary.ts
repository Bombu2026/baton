import type { EndSummary } from "../summary";
import type { SuggestionState } from "./rules";

export function summarizeBox(s: SuggestionState): EndSummary {
  const { cleans, rims, misses } = s.tally;
  return { headline: "Review complete", facts: [`${cleans} clean`, `${rims} on the rim`, `${misses} missed`] };
}
