import { parseReplay, type GameRegistry } from '@baton/engine';
import { settleDay, settlePractice, type DaySettlement, type LinkCrypto, type RejectReason, type ReplayStore, type StoredReplay } from '@baton/verifier';
import { dayNumber } from '../lib/time';
import type { LocalLinkStore } from './local-store';
import type { Day, DayBoard, GameId, Leaderboard, LeaderboardEntry } from './types';

export interface LeaderboardDeps {
  /** Daily runs. */
  readonly store: Pick<ReplayStore, 'list'>;
  /** Test shifts, kept apart. */
  readonly practiceStore: Pick<ReplayStore, 'list'>;
  /** Wallet links, shared by both boards. */
  readonly links: Pick<LocalLinkStore, 'list'>;
  readonly registry: GameRegistry;
  readonly appSalt: Uint8Array;
  readonly gameForDay: (day: number) => GameId;
  /** The key this browser plays under, to mark its lines. */
  readonly me: () => Promise<string | null>;
  /** Web Crypto for the link signatures. Defaults to `globalThis.crypto.subtle`. */
  readonly subtle?: LinkCrypto;
}

// The browser replays up to ten valid runs (docs/architecture.md §6).
export const REPLAYED_TOP = 10;

// Reasons that only mean "not on this board": another day, another game, an older run of a ranked
// player, or a copy of an older run.
const NOT_ON_BOARD: ReadonlySet<RejectReason> = new Set<RejectReason>(['wrong-day', 'wrong-game', 'superseded', 'unknown-game', 'copied-inputs']);

interface Marks {
  readonly wallets: ReadonlyMap<string, string>;
  readonly me: string | null;
}

function divergedEntry(stored: StoredReplay | undefined, marks: Marks): LeaderboardEntry | null {
  if (stored === undefined) return null;
  const parsed = parseReplay(stored.replay);
  if (!parsed.ok) return null;
  const { player, score } = parsed.value;
  return { rank: null, player, wallet: marks.wallets.get(player) ?? null, mine: player === marks.me, payable: false, score, status: 'diverged', runId: stored.id };
}

// Only the daily board can show a payable line: practice runs never reach the pot.
function boardOf(result: DaySettlement, stored: readonly StoredReplay[], me: string | null, pot: boolean): DayBoard {
  const payableId = pot ? (result.payable?.id ?? null) : null;
  const marks: Marks = { wallets: new Map(result.links.accepted.map((link) => [link.guest, link.wallet])), me };
  const ranked = result.ranking.map(
    (entry, index): LeaderboardEntry => ({
      rank: index + 1,
      player: entry.player,
      wallet: entry.wallet,
      mine: entry.player === me,
      payable: entry.id === payableId,
      score: entry.score,
      status: 'verified',
      runId: entry.id,
    }),
  );
  const byId = new Map(stored.map((entry) => [entry.id, entry]));
  const diverged = result.rejected
    .filter((rejection) => !NOT_ON_BOARD.has(rejection.reason))
    .flatMap((rejection) => divergedEntry(byId.get(rejection.id), marks) ?? []);
  return { game: result.game, entries: [...ranked, ...diverged], unchecked: result.unchecked.length + result.skipped.length };
}

const linkCheck = (deps: LeaderboardDeps) => (deps.subtle === undefined ? {} : { subtle: deps.subtle });

// The daily board ranks the game of the day and nothing else, whatever the screen asks for.
async function daily(deps: LeaderboardDeps, day: Day, requested: GameId | undefined): Promise<DayBoard> {
  const n = dayNumber(day);
  const scheduled = deps.gameForDay(n);
  if (requested !== undefined && requested !== scheduled) return { game: requested, entries: [], unchecked: 0 };
  const [stored, links, me] = await Promise.all([deps.store.list(n), deps.links.list(n), deps.me()]);
  const options = { day: n, appSalt: deps.appSalt, gameForDay: deps.gameForDay, limit: REPLAYED_TOP, ...linkCheck(deps) };
  return boardOf(await settleDay(stored, links, deps.registry, options), stored, me, true);
}

async function practice(deps: LeaderboardDeps, day: Day, game: GameId): Promise<DayBoard> {
  const n = dayNumber(day);
  const [stored, links, me] = await Promise.all([deps.practiceStore.list(n), deps.links.list(n), deps.me()]);
  const options = { day: n, game, appSalt: deps.appSalt, limit: REPLAYED_TOP, ...linkCheck(deps) };
  return boardOf(await settlePractice(stored, links, deps.registry, options), stored, me, false);
}

export function createLeaderboard(deps: LeaderboardDeps): Leaderboard {
  return {
    localOnly: true,
    list: (day, game) => daily(deps, day, game),
    practice: (day, game) => practice(deps, day, game),
    // Nothing is settled until the pot contract pays a day.
    archive: () => Promise.resolve([]),
  };
}
