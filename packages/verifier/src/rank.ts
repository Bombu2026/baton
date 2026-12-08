import { sha256, toHex, utf8, type GameRegistry } from "@baton/engine";
import { replayInOrder } from "./rank-replay";
import { mergeById, screen, type ScreenScope } from "./rank-screen";
import {
  byClaim,
  byId,
  type DayRanking,
  type PayableFilter,
  type PracticeOptions,
  type RankOptions,
  type RejectedEntry,
  type ReplayLimits,
} from "./rank-types";
import type { StoredReplay } from "./store";

export type {
  DayRanking,
  GameCalendar,
  PayableFilter,
  PracticeOptions,
  RankedEntry,
  RankOptions,
  RejectedEntry,
  RejectReason,
  ReplayLimits,
  SkippedEntry,
  SkipReason,
} from "./rank-types";

export const DEFAULT_MAX_REPLAYS_PER_PLAYER = 3;

function bound(name: string, value: number | undefined, fallback: number): number {
  const chosen = value ?? fallback;
  if (!Number.isSafeInteger(chosen) || chosen < 1) throw new RangeError(`rankDay: ${name} ${chosen} must be an integer >= 1`);
  return chosen;
}

const NOBODY_PAYABLE = (): boolean => false;

function rankGame(entries: readonly StoredReplay[], scope: ScreenScope, appSalt: Uint8Array, limits: ReplayLimits & PayableFilter): DayRanking {
  const limit = bound("limit", limits.limit, 1);
  const maxReplaysPerPlayer = bound("maxReplaysPerPlayer", limits.maxReplaysPerPlayer, DEFAULT_MAX_REPLAYS_PER_PLAYER);
  const { unique, conflicts } = mergeById(entries);
  const screened = unique.map((entry) => screen(entry, scope));
  const candidates = screened.flatMap((s) => ("candidate" in s ? [s.candidate] : [])).sort(byClaim);
  // By default every claim may be replayed once: a flood of forgeries cannot leave a claim unchecked.
  const maxReplays = bound("maxReplays", limits.maxReplays, Math.max(1, candidates.length));
  const bounds = { limit, maxReplaysPerPlayer, maxReplays, isPayable: limits.isPayable ?? NOBODY_PAYABLE };
  const pass = replayInOrder(candidates, scope.registry, appSalt, bounds);
  const rejected = [
    ...conflicts.map((id): RejectedEntry => ({ id, reason: "duplicate-id" })),
    ...screened.flatMap((s) => ("rejected" in s ? [s.rejected] : [])),
    ...pass.rejected,
  ];
  return {
    game: scope.game,
    winner: pass.settled ? (pass.ranking[0] ?? null) : null,
    payable: pass.payable,
    ranking: pass.ranking,
    rejected: rejected.sort(byId),
    unchecked: pass.unchecked,
    skipped: pass.skipped,
    replays: pass.replays,
    complete: pass.skipped.length === 0,
    digest: toHex(sha256(utf8(pass.ranking.map((r) => r.id).join("\n")))),
  };
}

/** Ranks one day. Only the game the calendar schedules for that day counts: there is no override. */
export function rankDay(entries: readonly StoredReplay[], registry: GameRegistry, opts: RankOptions): DayRanking {
  const game = opts.gameForDay(opts.day);
  return rankGame(entries, { day: opts.day, game, registry }, opts.appSalt, opts);
}

/** Ranks practice runs of any game. Never use it for the pot: the day's ranking is `rankDay`. */
export function rankPractice(entries: readonly StoredReplay[], registry: GameRegistry, opts: PracticeOptions): DayRanking {
  return rankGame(entries, { day: opts.day, game: opts.game, registry }, opts.appSalt, opts);
}
