import { parseReplay, type GameRegistry } from '@baton/engine';
import { settleDay, settlePractice, type DaySettlement, type LinkCrypto, type RejectReason, type ReplayStore, type StoredLink, type StoredReplay } from '@baton/verifier';
import { dayNumber } from '../lib/time';
import type { LocalLinkStore } from './local-store';
import type { ReadRemoteDay, RemoteDay } from './remote/day-reader';
import { mergeDay, type Published } from './remote/merge-day';
import type { BoardSource, Day, DayBoard, EntryStatus, GameId, Leaderboard, LeaderboardEntry } from './types';

export interface LeaderboardDeps {
  /** Daily runs. */
  readonly store: Pick<ReplayStore, 'list'>;
  /** Test shifts, kept apart. */
  readonly practiceStore: Pick<ReplayStore, 'list'>;
  /** Wallet links, shared by both boards. */
  readonly links: Pick<LocalLinkStore, 'list'>;
  readonly registry: GameRegistry;
  /** The registry a day is ranked with: the engine the calendar pins for its game. Absent: `registry`. */
  readonly registryForDay?: (day: number) => GameRegistry;
  readonly appSalt: Uint8Array;
  readonly gameForDay: (day: number) => GameId;
  /** The key this browser plays under, to mark its lines. */
  readonly me: () => Promise<string | null>;
  /** Web Crypto for the link signatures. Defaults to `globalThis.crypto.subtle`. */
  readonly subtle?: LinkCrypto;
  /** The day as Arweave lists it, on a network with a pot. Absent: this browser's runs only. */
  readonly remote?: ReadRemoteDay;
  /** With `remote`: whether a run or link of this browser went to Turbo or is on its way. Absent: all did. */
  readonly published?: Published;
}

// The browser replays up to ten valid runs (docs/architecture.md §6), wherever they come from.
export const REPLAYED_TOP = 10;

// Reasons that only mean "not on this board": another day, another game, an older run of a ranked
// player, or a copy of an older run.
const NOT_ON_BOARD: ReadonlySet<RejectReason> = new Set<RejectReason>(['wrong-day', 'wrong-game', 'superseded', 'unknown-game', 'copied-inputs']);

interface Marks {
  readonly wallets: ReadonlyMap<string, string>;
  readonly me: string | null;
}

/**
 * The runs and links one board ranks, where they come from, the local id of each run of this browser
 * found on Arweave, and the runs of this browser that never left it.
 */
interface BoardInput {
  readonly replays: readonly StoredReplay[];
  readonly links: readonly StoredLink[];
  readonly source: BoardSource | null;
  readonly localIds: ReadonlyMap<string, string>;
  readonly unpublished: readonly StoredReplay[];
}

function unrankedEntry(stored: StoredReplay | undefined, marks: Marks, status: EntryStatus): LeaderboardEntry | null {
  if (stored === undefined) return null;
  const parsed = parseReplay(stored.replay);
  if (!parsed.ok) return null;
  const { player, score } = parsed.value;
  return { rank: null, player, wallet: marks.wallets.get(player) ?? null, mine: player === marks.me, payable: false, score, status, runId: stored.id };
}

// Only the daily board can show a payable line: practice runs never reach the pot, and nobody is paid
// for a saturated day.
function boardOf(result: DaySettlement, input: BoardInput, me: string | null, pot: boolean): DayBoard {
  const payableId = pot && input.source !== 'saturated' ? (result.payable?.id ?? null) : null;
  const shownId = (id: string): string => input.localIds.get(id) ?? id;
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
      runId: shownId(entry.id),
    }),
  );
  const byId = new Map(input.replays.map((entry) => [entry.id, { ...entry, id: shownId(entry.id) }]));
  const diverged = result.rejected
    .filter((rejection) => !NOT_ON_BOARD.has(rejection.reason))
    .flatMap((rejection) => unrankedEntry(byId.get(rejection.id), marks, 'diverged') ?? []);
  const unpublished = input.unpublished.flatMap((stored) => unrankedEntry(stored, marks, 'unpublished') ?? []);
  const board = { game: result.game, entries: [...ranked, ...diverged, ...unpublished], unchecked: result.unchecked.length + result.skipped.length };
  return input.source === null ? board : { ...board, source: input.source };
}

const registryOn = (deps: LeaderboardDeps, day: number): GameRegistry => deps.registryForDay?.(day) ?? deps.registry;

const linkCheck = (deps: LeaderboardDeps) => (deps.subtle === undefined ? {} : { subtle: deps.subtle });

const NO_LOCAL_IDS: ReadonlyMap<string, string> = new Map();
const NOTHING_LISTED: Pick<RemoteDay, 'replays' | 'links'> = { replays: [], links: [] };

const sourceOf = (day: RemoteDay): BoardSource => (day.saturated ? 'saturated' : day.complete ? 'arweave' : 'partial');

// Arweave first, with the deposits of this browser no gateway lists yet that are sent or on their
// way. If no gateway answers, the board still shows this browser's runs and says so. A run that
// never left this browser ranks on neither: the verifier will not see it.
async function dailyInput(deps: LeaderboardDeps, day: number): Promise<BoardInput> {
  const [replays, links] = await Promise.all([deps.store.list(day), deps.links.list(day)]);
  if (deps.remote === undefined) return { replays, links, source: null, localIds: NO_LOCAL_IDS, unpublished: [] };
  try {
    const remote = await deps.remote(day);
    return { ...mergeDay(remote, replays, links, deps.published), source: sourceOf(remote) };
  } catch {
    return { ...mergeDay(NOTHING_LISTED, replays, links, deps.published), source: 'fallback' };
  }
}

// The daily board ranks the game of the day and nothing else, whatever the screen asks for.
async function daily(deps: LeaderboardDeps, day: Day, requested: GameId | undefined): Promise<DayBoard> {
  const n = dayNumber(day);
  const scheduled = deps.gameForDay(n);
  if (requested !== undefined && requested !== scheduled) return { game: requested, entries: [], unchecked: 0 };
  const [input, me] = await Promise.all([dailyInput(deps, n), deps.me()]);
  const options = { day: n, appSalt: deps.appSalt, gameForDay: deps.gameForDay, limit: REPLAYED_TOP, ...linkCheck(deps) };
  return boardOf(await settleDay(input.replays, input.links, registryOn(deps, n), options), input, me, true);
}

async function practice(deps: LeaderboardDeps, day: Day, game: GameId): Promise<DayBoard> {
  const n = dayNumber(day);
  const [replays, links, me] = await Promise.all([deps.practiceStore.list(n), deps.links.list(n), deps.me()]);
  const options = { day: n, game, appSalt: deps.appSalt, limit: REPLAYED_TOP, ...linkCheck(deps) };
  const input = { replays, links, source: null, localIds: NO_LOCAL_IDS, unpublished: [] };
  return boardOf(await settlePractice(replays, links, registryOn(deps, n), options), input, me, false);
}

export function createLeaderboard(deps: LeaderboardDeps): Leaderboard {
  return {
    localOnly: deps.remote === undefined,
    list: (day, game) => daily(deps, day, game),
    practice: (day, game) => practice(deps, day, game),
    // Nothing is settled until the pot contract pays a day.
    archive: () => Promise.resolve([]),
  };
}
