import type { Replay, ReplayParseCode, VerifyReason } from "@baton/engine";

/** The game id the calendar schedules for a day. */
export type GameCalendar = (day: number) => string;

export type RejectReason =
  | "bad-entry"
  | "duplicate-id"
  | "wrong-day"
  | "wrong-game"
  | "unknown-game"
  | "superseded"
  | "copied-inputs"
  | `parse-${ReplayParseCode}`
  | VerifyReason;

/** `player-cap`: the key had used its share of replays and the budget ran out before its turn came back. */
export type SkipReason = "player-cap" | "budget";

export interface RankedEntry {
  readonly id: string;
  readonly height: number;
  readonly player: string;
  readonly score: number;
  readonly stateHash: string;
}

export interface RejectedEntry {
  readonly id: string;
  readonly reason: RejectReason;
}

export interface SkippedEntry {
  readonly id: string;
  readonly reason: SkipReason;
}

export interface ReplayLimits {
  /**
   * How many valid players to rank. Claims below the limit-th validated score are not replayed,
   * except those of payable keys while no payable run is ranked yet.
   */
  readonly limit?: number;
  /** Replays one key may use before every other key has had its turn. */
  readonly maxReplaysPerPlayer?: number;
  /**
   * Replays in all. What is left once it is spent is skipped, never assumed valid. By default, one
   * per claim that passed the cheap checks: nothing is skipped.
   */
  readonly maxReplays?: number;
}

export interface PayableFilter {
  /** True for the keys the pot may pay: those with a valid link that day. Nobody by default. */
  readonly isPayable?: (player: string) => boolean;
}

export interface RankOptions extends ReplayLimits, PayableFilter {
  readonly day: number;
  readonly appSalt: Uint8Array;
  readonly gameForDay: GameCalendar;
}

export interface PracticeOptions extends ReplayLimits, PayableFilter {
  readonly day: number;
  readonly game: string;
  readonly appSalt: Uint8Array;
}

export interface DayRanking {
  readonly game: string;
  /** Null when nothing is valid, or when a skipped claim could still beat the best valid run. */
  readonly winner: RankedEntry | null;
  /**
   * The best valid run of a payable key. Null when there is none, or when a skipped claim of a
   * payable key could still beat it.
   */
  readonly payable: RankedEntry | null;
  readonly ranking: readonly RankedEntry[];
  readonly rejected: readonly RejectedEntry[];
  readonly unchecked: readonly string[];
  readonly skipped: readonly SkippedEntry[];
  readonly replays: number;
  /** True when no claim was skipped for lack of budget. */
  readonly complete: boolean;
  readonly digest: string;
}

export interface Candidate {
  readonly id: string;
  readonly height: number;
  readonly replay: Replay;
}

const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export interface Claim {
  readonly id: string;
  readonly height: number;
  readonly score: number;
}

/** Claim order: higher score first, then the older run, then the lower id. */
export const compareClaims = (a: Claim, b: Claim): number => b.score - a.score || a.height - b.height || compareIds(a.id, b.id);

export const claimOf = (c: Candidate): Claim => ({ id: c.id, height: c.height, score: c.replay.score });

export const byClaim = (a: Candidate, b: Candidate): number => compareClaims(claimOf(a), claimOf(b));

/** Age order: the older run first, then the lower id. */
export const byAge = (a: Candidate, b: Candidate): number => a.height - b.height || compareIds(a.id, b.id);

export const byId = (a: { readonly id: string }, b: { readonly id: string }): number => compareIds(a.id, b.id);
