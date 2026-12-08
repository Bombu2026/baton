import { describe, expect, test } from 'bun:test';
import { APP_SALT_DEV, serializeLink } from '@baton/engine';
import { registry } from '@baton/games';
import { passTheBaton } from '@baton/games/pass-the-baton';
import { fileRun } from '../filing';
import { createLeaderboard, type LeaderboardDeps } from '../leaderboard';
import type { GatewayReport } from '@baton/storage';
import { DAY, DAY_TEXT, localStack, otherGuest, player, signedBy, type LocalStack } from '../test-support';
import type { RemoteDay } from './day-reader';
import { runText } from './test-runs';
import { botShift } from '../test-support';

const WALLET = 'AwiNqyEHaAM6yPzT2stqxEia6UcF7ynfi4uWmumBCrWo';
const BLOCK = 1_700_000;
const id = (letter: string): string => letter.repeat(43);

function boardWith(stack: LocalStack, remote: LeaderboardDeps['remote'], extra: Partial<LeaderboardDeps> = {}) {
  return createLeaderboard({
    store: stack.store,
    practiceStore: stack.practiceStore,
    links: stack.links,
    registry,
    appSalt: APP_SALT_DEV,
    gameForDay: stack.gameForDay,
    me: () => Promise.resolve(player(1)),
    ...(remote === undefined ? {} : { remote }),
    ...extra,
  });
}

const day = (replays: RemoteDay['replays'], links: RemoteDay['links'] = []): RemoteDay => ({ replays, links, saturated: false, complete: true, gateways: [] });

const DOWN: GatewayReport = { gateway: 'https://arweave.net', kind: 'replay', items: 0, pages: 0, error: 'down', saturated: false, malformed: 0 };

// A guest of another browser plays here and links a wallet: its run would be payable.
async function linkedRun(stack: LocalStack) {
  const guest = await otherGuest();
  const filed = await fileRun(passTheBaton, DAY, guest.key, botShift(guest.key, 'perfect'), stack.filing);
  await stack.links.file(await signedBy(guest, guest.key, WALLET));
  return filed.stored?.id ?? '';
}

describe('the daily board on a network with a pot', () => {
  test('reads the day from Arweave and adds the runs of this browser not in a block yet', async () => {
    const stack = localStack();
    const mine = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const board = boardWith(stack, () => Promise.resolve(day([{ id: id('B'), height: BLOCK, replay: runText(player(2), 'perfect') }])));

    const result = await board.list(DAY_TEXT);

    expect(result.source).toBe('arweave');
    expect(result.entries.map((entry) => [entry.rank, entry.player, entry.mine, entry.runId])).toEqual([
      [1, player(2), false, id('B')],
      [2, player(1), true, mine.stored?.id ?? ''],
    ]);
  });

  test('a run of this browser found in a block keeps its id in this browser', async () => {
    const stack = localStack();
    const mine = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const board = boardWith(stack, () => Promise.resolve(day([{ id: id('C'), height: BLOCK, replay: mine.text }])));

    const result = await board.list(DAY_TEXT);

    expect(result.entries.map((entry) => [entry.rank, entry.runId])).toEqual([[1, mine.stored?.id ?? '']]);
  });

  test('a wallet link in a block makes its guest payable', async () => {
    const stack = localStack();
    const guest = await otherGuest();
    const link = serializeLink(await signedBy(guest, guest.key, WALLET));
    const remote = day([{ id: id('D'), height: BLOCK, replay: runText(guest.key, 'perfect') }], [{ id: id('E'), height: BLOCK, link }]);
    const board = boardWith(stack, () => Promise.resolve(remote));

    const [top] = (await board.list(DAY_TEXT)).entries;

    expect(top).toMatchObject({ rank: 1, player: guest.key, wallet: WALLET, payable: true });
  });

  test('falls back to the runs of this browser when Arweave does not answer', async () => {
    const stack = localStack();
    const mine = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const board = boardWith(stack, () => Promise.reject(new Error('Arweave did not answer.')));

    const result = await board.list(DAY_TEXT);

    expect(result.source).toBe('fallback');
    expect(result.entries.map((entry) => entry.runId)).toEqual([mine.stored?.id ?? '']);
  });

  test('a run of this browser that is neither sent nor on its way does not rank, and is never payable', async () => {
    const stack = localStack();
    const runId = await linkedRun(stack);
    const board = boardWith(stack, () => Promise.resolve(day([])), { published: () => false });

    const result = await board.list(DAY_TEXT);

    expect(result.source).toBe('arweave');
    expect(result.entries.map((entry) => [entry.rank, entry.status, entry.payable, entry.runId])).toEqual([[null, 'unpublished', false, runId]]);
  });

  test('a wallet link that did not go leaves the run a guest run', async () => {
    const stack = localStack();
    await linkedRun(stack);
    const board = boardWith(stack, () => Promise.resolve(day([])), { published: (kind) => kind === 'replay' });

    const result = await board.list(DAY_TEXT);

    expect(result.entries.map((entry) => [entry.rank, entry.wallet, entry.payable])).toEqual([[1, null, false]]);
  });

  test('with Arweave silent, a run that did not go still does not rank', async () => {
    const stack = localStack();
    await linkedRun(stack);
    const board = boardWith(stack, () => Promise.reject(new Error('Arweave did not answer.')), { published: () => false });

    const result = await board.list(DAY_TEXT);

    expect(result.source).toBe('fallback');
    expect(result.entries.map((entry) => [entry.rank, entry.status])).toEqual([[null, 'unpublished']]);
  });

  test('a run that a gateway lists ranks, whatever this browser kept about it', async () => {
    const stack = localStack();
    const mine = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const board = boardWith(stack, () => Promise.resolve(day([{ id: id('C'), height: BLOCK, replay: mine.text }])), { published: () => false });

    const result = await board.list(DAY_TEXT);

    expect(result.entries.map((entry) => [entry.rank, entry.runId])).toEqual([[1, mine.stored?.id ?? '']]);
  });

  test('a saturated day pays nobody, and the board says so', async () => {
    const stack = localStack();
    await linkedRun(stack);
    const board = boardWith(stack, () => Promise.resolve({ ...day([]), saturated: true, complete: false }));

    const result = await board.list(DAY_TEXT);

    expect(result.source).toBe('saturated');
    expect(result.entries.map((entry) => [entry.rank, entry.wallet, entry.payable])).toEqual([[1, WALLET, false]]);
  });

  test('a day read in part says so, and still shows who would win', async () => {
    const stack = localStack();
    await linkedRun(stack);
    const board = boardWith(stack, () => Promise.resolve({ ...day([]), complete: false, gateways: [DOWN] }));

    const result = await board.list(DAY_TEXT);

    expect(result.source).toBe('partial');
    expect(result.entries.map((entry) => [entry.rank, entry.payable])).toEqual([[1, true]]);
  });

  test('test shifts never ask Arweave', async () => {
    const stack = localStack();
    let asked = 0;
    const board = boardWith(stack, () => {
      asked++;
      return Promise.resolve(day([]));
    });

    await board.practice(DAY_TEXT, 'pass-the-baton');

    expect(asked).toBe(0);
    expect(board.localOnly).toBe(false);
    expect(boardWith(stack, undefined).localOnly).toBe(true);
  });
});
