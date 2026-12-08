// How a run ended, in a few words, for a page that shows the result in place of the games' own
// end cards. Read from the final state only, so it is the same for everyone who replays the run.

export interface EndSummary {
  /** Why the run ended: "Hit a partition", "Shift complete". */
  readonly headline: string;
  /** Two or three short facts of the run: "12 of 48 gaps". */
  readonly facts: readonly string[];
}

export type Summarize<S> = (state: S) => EndSummary;
