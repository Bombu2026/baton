import { describe, expect, test } from 'bun:test';
import type { ArchivedDay, DayBoard, Leaderboard, LeaderboardEntry, PlayResult } from '../services/types';
import { placementOf, rankedEntries, yesterdayWinner, type ShownWallet } from './standing';

const GUEST_A = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const GUEST_B = '9pQrT2aBgAsUtg2CW87d97TXJSDpbD5jBkheTqA83TZR';
const GUEST_C = 'DpbD5jBkheTqA83TZRuJosgAsU7xKXtg2CW87d97TXJS';
const WALLET_B = 'HkheTqA83TZRuJosgAsU7xKXtg2CW87d97TXJSDpbD5j';

interface EntryShape {
  readonly rank: number | null;
  readonly player: string;
  readonly score: number;
  readonly runId: string | null;
  readonly wallet?: string | null;
  readonly mine?: boolean;
}

const entry = (shape: EntryShape): LeaderboardEntry => ({
  rank: shape.rank,
  player: shape.player,
  wallet: shape.wallet ?? null,
  mine: shape.mine ?? false,
  payable: shape.wallet !== undefined && shape.wallet !== null,
  score: shape.score,
  status: shape.rank === null ? 'diverged' : 'verified',
  runId: shape.runId,
});

// A, this browser, leads as a guest. B counts for a wallet. C diverged and is not ranked.
const BOARD: DayBoard = {
  game: 'pass-the-baton',
  entries: [
    entry({ rank: 1, player: GUEST_A, score: 2400, runId: 'run-a', mine: true }),
    entry({ rank: 2, player: GUEST_B, score: 1800, runId: 'run-b', wallet: WALLET_B }),
    entry({ rank: null, player: GUEST_C, score: 9999, runId: 'run-c' }),
  ],
  unchecked: 0,
};

const shownWallet: ShownWallet = (item) => item.wallet;

function result(runId: string | null, score: number): PlayResult {
  return {
    game: 'pass-the-baton',
    day: '2026-12-08',
    player: GUEST_A,
    wallet: null,
    score,
    runId,
    verdict: { kind: 'valid', game: 'pass-the-baton', gameTitle: 'Pass the Baton', dayLabel: '', player: GUEST_A, score },
    replay: '{}',
  };
}

describe('rankedEntries', () => {
  test('keeps only ranked runs, best first', () => {
    expect(rankedEntries(BOARD).map((item) => item.player)).toEqual([GUEST_A, GUEST_B]);
  });
});

describe('placementOf', () => {
  test('reads the rank of the run just played from its own row', () => {
    expect(placementOf(BOARD, result('run-a', 2400), shownWallet)).toEqual({ rank: 1, saved: false });
  });

  test('says the run is saved once its row counts for a wallet', () => {
    const linked: DayBoard = { ...BOARD, entries: [entry({ rank: 1, player: GUEST_A, score: 2400, runId: 'run-a', mine: true, wallet: WALLET_B })] };

    expect(placementOf(linked, result('run-a', 2400), shownWallet)).toEqual({ rank: 1, saved: true });
  });

  test('says when a better run of this browser still holds the rank', () => {
    expect(placementOf(BOARD, result('run-new', 900), shownWallet)).toEqual({ rank: 1, saved: false, bestStands: true });
  });

  test('gives the rank a score would take when its row is not on the board', () => {
    const others: DayBoard = { ...BOARD, entries: BOARD.entries.filter((item) => !item.mine) };

    expect(placementOf(others, result('run-new', 2000), shownWallet)).toEqual({ rank: 1, saved: false });
    expect(placementOf(others, result('run-new', 1000), shownWallet)).toEqual({ rank: 2, saved: false });
  });

  test('has no rank for a run that was not filed', () => {
    expect(placementOf(BOARD, result(null, 5000), shownWallet)).toEqual({ rank: null, saved: false });
  });
});

function fakeLeaderboard(archive: readonly ArchivedDay[], boards: Readonly<Record<string, DayBoard>>): Leaderboard & { readonly asked: string[] } {
  const asked: string[] = [];
  return {
    localOnly: true,
    asked,
    list: (day) => {
      asked.push(day);
      return Promise.resolve(boards[day] ?? { game: 'pass-the-baton', entries: [], unchecked: 0 });
    },
    practice: (_day, game) => Promise.resolve({ game, entries: [], unchecked: 0 }),
    archive: () => Promise.resolve(archive),
  };
}

const archived = (day: string): ArchivedDay => ({
  day,
  gameTitle: 'Pass the Baton',
  winner: WALLET_B,
  score: 2100,
  payout: null,
  payment: 'paid',
  replay: 'concordant',
});

describe('yesterdayWinner', () => {
  test('takes the settled winner from the archive first', async () => {
    const leaderboard = fakeLeaderboard([archived('2026-12-07')], {});

    expect(await yesterdayWinner(leaderboard, '2026-12-08')).toEqual({ wallet: WALLET_B, score: 2100 });
    expect(leaderboard.asked).toEqual([]);
  });

  test("falls back to the run yesterday's board would pay", async () => {
    const leaderboard = fakeLeaderboard([], { '2026-12-07': BOARD });

    expect(await yesterdayWinner(leaderboard, '2026-12-08')).toEqual({ wallet: WALLET_B, score: 1800 });
    expect(leaderboard.asked).toEqual(['2026-12-07']);
  });

  test('shows the top guest run when no run of yesterday had a wallet', async () => {
    const guests: DayBoard = { ...BOARD, entries: [BOARD.entries[0] as LeaderboardEntry] };
    const leaderboard = fakeLeaderboard([], { '2026-12-07': guests });

    expect(await yesterdayWinner(leaderboard, '2026-12-08')).toEqual({ wallet: null, score: 2400 });
  });

  test('names nobody for a saturated day: the pot paid nobody', async () => {
    const saturated: DayBoard = { ...BOARD, source: 'saturated', entries: BOARD.entries.map((item) => ({ ...item, payable: false })) };

    expect(await yesterdayWinner(fakeLeaderboard([], { '2026-12-07': saturated }), '2026-12-08')).toBeNull();
  });

  test('returns null when yesterday has no run', async () => {
    expect(await yesterdayWinner(fakeLeaderboard([], {}), '2026-12-08')).toBeNull();
  });

  test('ignores an archived day that is not yesterday', async () => {
    expect(await yesterdayWinner(fakeLeaderboard([archived('2026-12-05')], {}), '2026-12-08')).toBeNull();
  });
});
