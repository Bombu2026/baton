import { addDays } from '../lib/time';
import type { Day, DayBoard, Leaderboard, LeaderboardEntry, PlayResult } from '../services/types';

// The leaderboard service ranks a day. These helpers read what the screen needs from it.

export interface Winner {
  /** The wallet the winning run counts for, or null when the best run of the day was a guest run. */
  readonly wallet: string | null;
  readonly score: number;
}

/** Where a run sits on its board. */
export interface Placement {
  readonly rank: number | null;
  /** True once the run counts for a wallet: the pot can pay it. */
  readonly saved: boolean;
  /** True when an earlier run of this browser holds the rank: this one scored no better. */
  readonly bestStands?: boolean;
}

/** The address a row shows, or null for a guest row. */
export type ShownWallet = (entry: LeaderboardEntry) => string | null;

export function rankedEntries(board: DayBoard): readonly LeaderboardEntry[] {
  return board.entries.filter((entry) => entry.rank !== null);
}

/** Its own row once filed; the better run of this browser if that one holds; else the rank it would take. */
export function placementOf(board: DayBoard, result: PlayResult, shownWallet: ShownWallet): Placement {
  if (result.runId === null) return { rank: null, saved: false };
  const ranked = rankedEntries(board);
  const own = ranked.find((entry) => entry.runId === result.runId);
  if (own !== undefined) return { rank: own.rank, saved: shownWallet(own) !== null };
  const best = ranked.find((entry) => entry.mine);
  if (best !== undefined && best.score >= result.score) return { rank: best.rank, saved: shownWallet(best) !== null, bestStands: true };
  const ahead = ranked.filter((entry) => entry.score > result.score && !entry.mine).length;
  return { rank: ahead + 1, saved: false };
}

const ARCHIVE_LOOKBACK = 1;

/**
 * The winner of the day before `today`. A settled day from the archive wins; until the pot pays
 * anything, it falls back to yesterday's board: the run the pot would pay, else the top guest run.
 * A saturated day has no winner.
 */
export async function yesterdayWinner(leaderboard: Leaderboard, today: Day): Promise<Winner | null> {
  const yesterday = addDays(today, -1);
  const archived = (await leaderboard.archive(ARCHIVE_LOOKBACK)).find((day) => day.day === yesterday);
  if (archived !== undefined) {
    return archived.winner === null || archived.score === null ? null : { wallet: archived.winner, score: archived.score };
  }
  const board = await leaderboard.list(yesterday);
  if (board.source === 'saturated') return null;
  const ranked = rankedEntries(board);
  const top = ranked.find((entry) => entry.payable) ?? ranked[0];
  return top === undefined ? null : { wallet: top.wallet, score: top.score };
}
