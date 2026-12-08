import { describe, expect, test } from 'bun:test';
import { APP_SALT_DEV } from '@baton/engine';
import { gameForDay, games, getGame, registry } from '@baton/games';
import { passTheBaton } from '@baton/games/pass-the-baton';
import { networkSalt, resolveLinks } from '@baton/verifier';
import { NETWORK } from '../config';
import { createCatalog } from './catalog';
import { fileRun } from './filing';
import { createServices } from './index';
import { createLeaderboard, REPLAYED_TOP } from './leaderboard';
import {
  createLocalLinkStore,
  createLocalReplayStore,
  createMemoryStorage,
  DEFAULT_LIMITS,
  PRACTICE_STORAGE_KEY,
  REPLAYS_STORAGE_KEY,
  type KeyValueStorage,
} from './local-store';
import { createPot } from './pot';
import { buildItem } from './remote/deposit-build';
import { fakeArweave } from './remote/fake-arweave';
import { createSession } from './session';
import { botShift, DAY, DAY_TEXT, localStack, player } from './test-support';

describe('catalog', () => {
  const catalog = createCatalog({ games, gameForDay });

  test('lists every registered game with its rules and limits', async () => {
    const list = await catalog.list();

    expect(list.map((game) => game.id)).toEqual(games.map((game) => game.definition.id));
    expect(list[0]).toMatchObject({
      id: 'pass-the-baton',
      title: 'Pass the Baton',
      howTo: passTheBaton.meta.howToPlay,
      gesture: 'Tap when the baton hits the line',
      gestureDesk: 'Click or press Space when the baton hits the line',
      startTap: false,
      duration: 'Up to 62 s',
      maxScore: 2400,
    });
    // Helicopter Money waits for a first tap: the tap that starts the run is handed to it.
    expect(list.filter((game) => game.startTap).map((game) => game.id)).toEqual(['helicopter-money']);
  });

  test("picks today's game from the day number", async () => {
    const today = await catalog.today(DAY_TEXT);

    expect(today.id).toBe(gameForDay(DAY).definition.id);
  });
});

describe('leaderboard', () => {
  test('ranks only the game scheduled for the day, even when asked for another', async () => {
    const storage = createMemoryStorage();
    const store = createLocalReplayStore(storage);
    const practiceStore = createLocalReplayStore(storage, DEFAULT_LIMITS, PRACTICE_STORAGE_KEY);
    await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'perfect'), { registry, store, appSalt: APP_SALT_DEV });
    const links = createLocalLinkStore(storage);
    const me = (): Promise<string | null> => Promise.resolve(null);
    const scheduled = createLeaderboard({ store, practiceStore, links, registry, appSalt: APP_SALT_DEV, gameForDay: () => 'suggestion-box', me });

    const byDefault = await scheduled.list(DAY_TEXT);
    const requested = await scheduled.list(DAY_TEXT, 'pass-the-baton');

    expect(byDefault).toEqual({ game: 'suggestion-box', entries: [], unchecked: 0 });
    expect(requested).toEqual({ game: 'pass-the-baton', entries: [], unchecked: 0 });
  });

  test('ranks practice runs per game on their own board', async () => {
    const stack = localStack();
    const practice = { ...stack.filing, store: stack.practiceStore };
    await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), practice);
    const best = await fileRun(passTheBaton, DAY, player(2), botShift(player(2), 'perfect'), practice);

    const board = await stack.leaderboard.practice(DAY_TEXT, 'pass-the-baton');

    expect(board.game).toBe('pass-the-baton');
    expect(board.entries.map((entry) => [entry.rank, entry.player])).toEqual([
      [1, player(2)],
      [2, player(1)],
    ]);
    expect(board.entries[0]?.runId).toBe(best.stored?.id ?? '');
    expect((await stack.leaderboard.list(DAY_TEXT)).entries).toEqual([]);
  });

  test('keeps the runs of another day off the board', async () => {
    const stack = localStack();
    await fileRun(passTheBaton, DAY - 1, player(1), botShift(player(1), 'noisy', DAY - 1), stack.filing);

    const board = await stack.leaderboard.list(DAY_TEXT);

    expect(board.entries).toEqual([]);
  });

  test('shows only the best run of each employee', async () => {
    const stack = localStack();
    await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const best = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'perfect'), stack.filing);

    const board = await stack.leaderboard.list(DAY_TEXT);

    expect(board.entries.map((entry) => entry.runId)).toEqual([best.stored?.id ?? '']);
  });

  test(`replays the top ${REPLAYED_TOP} and counts the rest as unchecked`, async () => {
    const stack = localStack();
    for (let index = 1; index <= REPLAYED_TOP + 2; index++) {
      await fileRun(passTheBaton, DAY, player(index), botShift(player(index), 'noisy'), stack.filing);
    }

    const board = await stack.leaderboard.list(DAY_TEXT);

    expect(board.entries).toHaveLength(REPLAYED_TOP);
    expect(board.entries.map((entry) => entry.rank)).toEqual(Array.from({ length: REPLAYED_TOP }, (_, i) => i + 1));
    expect(board.unchecked).toBeGreaterThanOrEqual(1);
  });

  test('has no settled day to archive before the contract exists', async () => {
    expect(await localStack().leaderboard.archive(7)).toEqual([]);
  });
});

describe('filing', () => {
  test('returns the verified run when the browser refuses to keep it', async () => {
    const full: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    const shift = botShift(player(1), 'noisy');

    const filed = await fileRun(passTheBaton, DAY, player(1), shift, { ...localStack(full).filing });

    expect(filed).toMatchObject({ status: 'failed', stored: null, verdict: { ok: true, score: shift.score } });
    expect(filed.note).toContain('This browser refused to keep the run');
  });

  test('says when it had to copy damaged storage aside', async () => {
    const storage = createMemoryStorage();
    storage.setItem(REPLAYS_STORAGE_KEY, '{damaged');

    const filed = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), localStack(storage).filing);

    expect(filed.status).toBe('filed');
    expect(filed.note).toContain(`${REPLAYS_STORAGE_KEY}.backup`);
  });

  test('verifies a run without filing it once the day is closed', async () => {
    const stack = localStack();

    const filed = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing, false);

    expect(filed).toMatchObject({ status: 'closed', stored: null, verdict: { ok: true } });
    expect(await stack.store.latest()).toBeNull();
  });
});

describe('session', () => {
  const session = createSession({ ...localStack().sessionDeps, getGame, now: () => Date.UTC(2026, 11, 7, 12) });
  const noStage = {} as HTMLElement;

  test('refuses an unknown game before drawing anything', async () => {
    await expect(session.play(noStage, 'payroll-admin')).rejects.toThrow('Unknown game "payroll-admin"');
  });

  test('refuses an address that no wallet can own, before signing anything', async () => {
    await expect(session.linkWallet('0'.repeat(32))).rejects.toThrow('not a Solana address');
  });
});

describe('pot', () => {
  test('reports a contract that is not deployed, with no balance to show', async () => {
    const snapshot = await createPot().get();

    expect(snapshot.status).toEqual({ kind: 'not-deployed' });
    expect(snapshot.balance).toBeNull();
  });
});

describe('services', () => {
  test('wire every seam on the given storage, with nothing filed yet', async () => {
    const storage = createMemoryStorage();
    const services = createServices({ storage, now: () => Date.UTC(2026, 11, 7, 12) });

    expect(services.session.localOnly).toBe(true);
    expect(services.leaderboard.localOnly).toBe(true);
    expect(services.publisher.enabled).toBe(false);
    expect(await services.verifier.lastRun()).toBeNull();
    expect((await services.leaderboard.list(DAY_TEXT)).entries).toEqual([]);
    expect((await services.leaderboard.practice(DAY_TEXT, 'pass-the-baton')).entries).toEqual([]);
    expect(storage.getItem(REPLAYS_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(PRACTICE_STORAGE_KEY)).toBeNull();
    expect(await services.session.identity()).toMatchObject({ kind: 'guest', today: null });
  });

  test.skipIf(NETWORK.name !== 'devnet')('sign wallet links with the salt of the devnet pot, as the verifier reads them', async () => {
    const storage = createMemoryStorage();
    const services = createServices({ storage, now: () => Date.UTC(2026, 11, 7, 12) });
    const wallet = 'AwiNqyEHaAM6yPzT2stqxEia6UcF7ynfi4uWmumBCrWo';

    expect(await services.session.linkWallet(wallet)).toMatchObject({ wallet, scope: 'today' });
    const filed = await createLocalLinkStore(storage).list(DAY);
    const onDevnet = await resolveLinks(filed, { day: DAY, appSalt: networkSalt('devnet') });
    const onDevSalt = await resolveLinks(filed, { day: DAY, appSalt: APP_SALT_DEV });

    expect([...onDevnet.wallets.values()]).toEqual([wallet]);
    expect(onDevSalt.wallets.size).toBe(0);
  });

  test('with a remote, wallet links go to Turbo and the board reads the gateways', async () => {
    const noon = Date.UTC(2026, 11, 7, 12);
    const arweave = fakeArweave({ now: () => noon });
    const remote = { network: 'devnet' as const, fetch: arweave.fetch, build: buildItem, powBits: 4 };
    const services = createServices({ storage: createMemoryStorage(), now: () => noon, remote });

    await services.session.linkWallet('AwiNqyEHaAM6yPzT2stqxEia6UcF7ynfi4uWmumBCrWo');
    for (let tries = 0; tries < 400 && arweave.items.size === 0; tries++) await Bun.sleep(5);
    const board = await services.leaderboard.list(DAY_TEXT);

    expect(services.session.localOnly).toBe(false);
    expect(services.leaderboard.localOnly).toBe(false);
    expect(services.publisher.enabled).toBe(true);
    expect(arweave.items.size).toBe(1);
    expect(board.source).toBe('arweave');
    expect(arweave.requests.some((request) => request.endsWith('/graphql'))).toBe(true);
  });
});
