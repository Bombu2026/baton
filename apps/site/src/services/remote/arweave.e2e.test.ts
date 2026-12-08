import { describe, expect, test } from 'bun:test';
import { APP_SALT_DEV } from '@baton/engine';
import { registry } from '@baton/games';
import { passTheBaton } from '@baton/games/pass-the-baton';
import { TURBO_UPLOAD_URL } from '@baton/storage';
import { NETWORKS } from '../../networks';
import { fileRun } from '../filing';
import { createIdentity } from '../identity';
import { createLeaderboard } from '../leaderboard';
import { createLocalLinkStore, createLocalReplayStore, createMemoryStorage, DEFAULT_LIMITS, PRACTICE_STORAGE_KEY } from '../local-store';
import { botShift, DAY, DAY_TEXT, NOON, otherGuest } from '../test-support';
import { buildItem } from './deposit-build';
import { fakeArweave } from './fake-arweave';
import { browserRemote, publishingLinks, publishingRuns, remoteServices, type RemoteDeps } from './index';
import { runText } from './test-runs';
import { sendItem } from './turbo-send';

const POW_BITS = 4;
const BUILT = { dev: false, publish: undefined };
const WALLET = 'AwiNqyEHaAM6yPzT2stqxEia6UcF7ynfi4uWmumBCrWo';

// One browser on devnet against a fake Turbo and fake gateways: the guest plays, links a wallet,
// both go to Arweave, a block takes them, and the board reads them back from the gateways.
async function browser(clock: { now: number }) {
  const arweave = fakeArweave({ now: () => clock.now });
  const storage = createMemoryStorage();
  const deps: RemoteDeps = { network: 'devnet', fetch: arweave.fetch, build: buildItem, powBits: POW_BITS };
  const remote = remoteServices(deps, { storage, now: () => clock.now, subtle: crypto.subtle });
  const store = publishingRuns(createLocalReplayStore(storage), remote.publisher);
  const links = publishingLinks(createLocalLinkStore(storage), remote.publisher);
  const identity = createIdentity({ storage, links, appSalt: APP_SALT_DEV, now: () => clock.now, subtle: crypto.subtle });
  const practiceStore = createLocalReplayStore(storage, DEFAULT_LIMITS, PRACTICE_STORAGE_KEY);
  const leaderboard = createLeaderboard({
    store,
    practiceStore,
    links,
    registry,
    appSalt: APP_SALT_DEV,
    gameForDay: () => passTheBaton.definition.id,
    me: identity.peek,
    remote: remote.readDay,
  });
  return { arweave, identity, leaderboard, publisher: remote.publisher, store };
}

describe('publishing on devnet, end to end with a fake Arweave', () => {
  test('a filed run and the wallet link go to Turbo, then the board reads them back from a block', async () => {
    const clock = { now: NOON };
    const { arweave, identity, leaderboard, publisher, store } = await browser(clock);
    const me = await identity.player();
    const filed = await fileRun(passTheBaton, DAY, me.key, botShift(me.key, 'noisy'), { registry, store, appSalt: APP_SALT_DEV });
    await identity.link(WALLET);
    const runId = filed.stored?.id ?? '';

    expect(publisher.runState(runId)).toEqual({ kind: 'working' });
    await publisher.idle();
    expect(publisher.runState(runId)).toEqual({ kind: 'sent' });
    expect(arweave.requests.filter((r) => r === `POST ${TURBO_UPLOAD_URL}/v1/tx`)).toHaveLength(2);

    const waiting = await leaderboard.list(DAY_TEXT);
    expect(waiting.source).toBe('arweave');
    expect(waiting.entries.map((e) => [e.rank, e.runId, e.wallet, e.payable])).toEqual([[1, runId, WALLET, true]]);

    arweave.mine();
    clock.now += 2 * 60_000;
    const read = arweave.requests.length;
    const inBlock = await leaderboard.list(DAY_TEXT);

    expect(arweave.requests.slice(read).filter((r) => r.includes('/raw/'))).toHaveLength(2);
    expect(inBlock.entries.map((e) => [e.rank, e.runId, e.wallet, e.payable, e.mine])).toEqual([[1, runId, WALLET, true, true]]);
  });

  test("another browser's run reaches this board only through Arweave", async () => {
    const clock = { now: NOON };
    const { arweave, identity, leaderboard, store } = await browser(clock);
    const me = await identity.player();
    await fileRun(passTheBaton, DAY, me.key, botShift(me.key, 'noisy'), { registry, store, appSalt: APP_SALT_DEV });
    const other = (await otherGuest()).key;
    const theirs = await buildItem({ kind: 'replay', text: runText(other, 'perfect'), network: 'devnet', powBits: POW_BITS });
    await sendItem(theirs, arweave.fetch);
    arweave.mine();

    const board = await leaderboard.list(DAY_TEXT);

    expect(board.entries.map((e) => [e.rank, e.player, e.mine])).toEqual([
      [1, other, false],
      [2, me.key, true],
    ]);
  });

  test('a network without a pot gets no remote at all', () => {
    expect(browserRemote(NETWORKS.mainnet, BUILT)).toBeNull();
    expect(browserRemote(NETWORKS.devnet, BUILT)?.network).toBe('devnet');
  });

  test('a dev server publishes nothing unless VITE_BATON_PUBLISH is 1', () => {
    expect(browserRemote(NETWORKS.devnet, { dev: true, publish: undefined })).toBeNull();
    expect(browserRemote(NETWORKS.devnet, { dev: true, publish: '0' })).toBeNull();
    expect(browserRemote(NETWORKS.devnet, { dev: true, publish: '1' })?.network).toBe('devnet');
    expect(browserRemote(NETWORKS.devnet, { dev: false, publish: undefined })?.network).toBe('devnet');
  });
});

