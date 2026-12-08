import { describe, expect, test } from 'bun:test';
import { serializeLink } from '@baton/engine';
import { createMemoryStorage, runIdOf, type KeyValueStorage } from '../local-store';
import { DAY, NOON, otherGuest, player, signedBy } from '../test-support';
import { buildItem, type BuildDeposit, type BuildRequest } from './deposit-build';
import { MAX_RECORDS } from './deposit-records';
import { fakeArweave, type FakeArweave } from './fake-arweave';
import { createPublisher, DEPOSITS_STORAGE_KEY, type DepositPublisher, type PublisherDeps } from './publisher';
import { runText } from './test-runs';
import { sendItem } from './turbo-send';

const POW_BITS = 4;
const WALLET = 'AwiNqyEHaAM6yPzT2stqxEia6UcF7ynfi4uWmumBCrWo';

interface Rig {
  readonly arweave: FakeArweave;
  readonly builds: BuildRequest[];
  readonly publisher: DepositPublisher;
  readonly storage: KeyValueStorage;
}

function rig(storage: KeyValueStorage = createMemoryStorage(), overrides: Partial<PublisherDeps> = {}, arweave = fakeArweave({ now: () => NOON })): Rig {
  const builds: BuildRequest[] = [];
  const build: BuildDeposit = (request) => {
    builds.push(request);
    return buildItem(request);
  };
  const publisher = createPublisher({
    network: 'devnet',
    storage,
    build,
    send: (item) => sendItem(item, arweave.fetch),
    canSign: () => Promise.resolve(true),
    isOpen: () => true,
    powBits: POW_BITS,
    ...overrides,
  });
  return { arweave, builds, publisher, storage };
}

const RUN = runText(player(1));
const RUN_ID = runIdOf(RUN);

async function linkText(): Promise<string> {
  const guest = await otherGuest();
  return serializeLink(await signedBy(guest, guest.key, WALLET));
}

describe('publishing to Arweave', () => {
  test('builds a filed run once, sends it, then calls it sent', async () => {
    const { arweave, builds, publisher } = rig();

    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'none' });
    publisher.publish('replay', RUN_ID, DAY, RUN);
    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'working' });
    await publisher.idle();

    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'sent' });
    expect(builds).toEqual([{ kind: 'replay', text: RUN, network: 'devnet', powBits: POW_BITS }]);
    expect(arweave.items.size).toBe(1);
  });

  test('publishes a run once, however often it is filed', async () => {
    const { arweave, builds, publisher } = rig();

    publisher.publish('replay', RUN_ID, DAY, RUN);
    publisher.publish('replay', RUN_ID, DAY, RUN);
    await publisher.idle();
    publisher.publish('replay', RUN_ID, DAY, RUN);
    await publisher.idle();

    expect(builds).toHaveLength(1);
    expect(arweave.requests).toHaveLength(1);
  });

  test('keeps the built item after a failure, and a retry sends the very same bytes', async () => {
    const { arweave, builds, publisher } = rig();
    arweave.failTurbo(503);
    publisher.publish('replay', RUN_ID, DAY, RUN);
    await publisher.idle();

    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'failed', message: 'Arweave did not answer.' });
    arweave.failTurbo(null);
    publisher.retry(RUN_ID);
    await publisher.idle();

    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'sent' });
    expect(builds).toHaveLength(1);
    expect(arweave.items.size).toBe(1);
  });

  test('keeps no item bytes once Turbo has the item', async () => {
    const { arweave, publisher, storage } = rig();
    arweave.failTurbo(503);
    publisher.publish('replay', RUN_ID, DAY, RUN);
    await publisher.idle();
    const [id] = [...JSON.parse(storage.getItem(DEPOSITS_STORAGE_KEY) ?? '{}').records].map((r: { itemId: string }) => r.itemId);

    expect(storage.getItem(DEPOSITS_STORAGE_KEY)).toContain('"bytes":"');
    arweave.failTurbo(null);
    publisher.retry(RUN_ID);
    await publisher.idle();

    expect(arweave.items.has(String(id))).toBe(true);
    expect(storage.getItem(DEPOSITS_STORAGE_KEY)).toContain('"bytes":null');
  });

  test('the next visit sends again what the last one built but could not send, while the day is open', async () => {
    const storage = createMemoryStorage();
    const first = rig(storage);
    first.arweave.failTurbo(503);
    first.publisher.publish('replay', RUN_ID, DAY, RUN);
    await first.publisher.idle();
    const builtId = [...first.arweave.items.keys()];

    const closed = rig(storage, { isOpen: () => false });
    closed.publisher.resume();
    await closed.publisher.idle();
    const open = rig(storage);
    open.publisher.resume();
    await open.publisher.idle();

    expect(builtId).toEqual([]);
    expect(closed.arweave.requests).toEqual([]);
    expect(open.builds).toEqual([]);
    expect(open.publisher.runState(RUN_ID)).toEqual({ kind: 'sent' });
    expect(open.arweave.items.size).toBe(1);
  });

  test('shows a wallet link of the day that did not go on the run, and a retry sends both', async () => {
    const arweave = fakeArweave({ now: () => NOON });
    const link = await linkText();
    const { publisher } = rig(createMemoryStorage(), {}, arweave);
    publisher.publish('replay', RUN_ID, DAY, RUN);
    await publisher.idle();
    arweave.failTurbo(429);
    publisher.publish('link', runIdOf(link), DAY, link);
    await publisher.idle();

    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'failed', message: 'Arweave did not answer.' });
    arweave.failTurbo(null);
    publisher.retry(RUN_ID);
    await publisher.idle();

    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'sent' });
    expect(arweave.items.size).toBe(2);
  });

  test('sends nothing from a browser that cannot sign Ed25519', async () => {
    const { arweave, builds, publisher } = rig(createMemoryStorage(), { canSign: () => Promise.resolve(false) });

    publisher.publish('replay', RUN_ID, DAY, RUN);
    await publisher.idle();

    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'none' });
    expect(builds).toEqual([]);
    expect(arweave.requests).toEqual([]);
  });

  test('says a build that failed, and tries the build again on retry', async () => {
    let fail = true;
    const { arweave, publisher } = rig(createMemoryStorage(), {
      build: (request) => (fail ? Promise.reject(new Error('The proof of work could not start.')) : buildItem(request)),
    });
    publisher.publish('replay', RUN_ID, DAY, RUN);
    await publisher.idle();

    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'failed', message: 'The proof of work could not start.' });
    fail = false;
    publisher.retry(RUN_ID);
    await publisher.idle();

    expect(publisher.runState(RUN_ID)).toEqual({ kind: 'sent' });
    expect(arweave.items.size).toBe(1);
  });

  test('keeps the deposit before the proof of work: a tab closed during the work leaves it for the next visit', async () => {
    const storage = createMemoryStorage();
    const first = rig(storage, { build: () => new Promise<never>(() => undefined) });
    first.publisher.publish('replay', RUN_ID, DAY, RUN);
    await Bun.sleep(1);

    const next = rig(storage);
    next.publisher.resume();
    await next.publisher.idle();

    expect(next.publisher.runState(RUN_ID)).toEqual({ kind: 'sent' });
    expect(next.arweave.items.size).toBe(1);
  });

  test('keeps nothing from a browser that cannot sign Ed25519', async () => {
    const { publisher, storage } = rig(createMemoryStorage(), { canSign: () => Promise.resolve(false) });

    publisher.publish('replay', RUN_ID, DAY, RUN);
    await publisher.idle();

    expect(storage.getItem(DEPOSITS_STORAGE_KEY)).toBeNull();
  });

  test('is busy while an item is on its way, so the page can warn before it closes', async () => {
    const { publisher } = rig();

    expect(publisher.busy()).toBe(false);
    publisher.publish('replay', RUN_ID, DAY, RUN);
    expect(publisher.busy()).toBe(true);
    await publisher.idle();

    expect(publisher.busy()).toBe(false);
  });

  test('counts an item as published while it is on its way and once Turbo has it, never after a failure', async () => {
    const { arweave, publisher } = rig();
    const link = await linkText();

    expect(publisher.published('replay', RUN_ID)).toBe(false);
    publisher.publish('replay', RUN_ID, DAY, RUN);
    expect(publisher.published('replay', RUN_ID)).toBe(true);
    await publisher.idle();
    arweave.failTurbo(503);
    publisher.publish('link', runIdOf(link), DAY, link);
    await publisher.idle();

    expect(publisher.published('replay', RUN_ID)).toBe(true);
    expect(publisher.published('link', runIdOf(link))).toBe(false);
  });

  test('past the record limit, the newest run of the day keeps its state and can be sent again', async () => {
    let turboUp = true;
    const sends: string[] = [];
    const { publisher } = rig(createMemoryStorage(), {
      build: (request) => Promise.resolve({ id: runIdOf(request.text).padEnd(43, 'a'), bytes: new Uint8Array([1]) }),
      send: (item) => {
        if (!turboUp) return Promise.resolve({ ok: false, retryable: true, message: 'Arweave did not answer.' });
        sends.push(item.id);
        return Promise.resolve({ ok: true });
      },
    });
    for (let index = 0; index < MAX_RECORDS; index++) publisher.publish('replay', String(index).padStart(16, '0'), DAY, `run-${index}`);
    await publisher.idle();
    turboUp = false;
    const best = 'ffffffffffffffff';
    publisher.publish('replay', best, DAY, 'the best run');
    await publisher.idle();

    expect(publisher.runState(best)).toEqual({ kind: 'failed', message: 'Arweave did not answer.' });
    turboUp = true;
    publisher.retry(best);
    await publisher.idle();
    expect(publisher.runState(best)).toEqual({ kind: 'sent' });
    expect(sends).toHaveLength(MAX_RECORDS + 1);
  });

  test('tells its listeners when a state changes', async () => {
    const { publisher } = rig();
    let calls = 0;
    const stop = publisher.subscribe(() => calls++);

    publisher.publish('replay', RUN_ID, DAY, RUN);
    await publisher.idle();
    stop();
    publisher.retry(RUN_ID);
    await publisher.idle();

    expect(calls).toBeGreaterThanOrEqual(2);
    const seen = calls;
    publisher.publish('replay', 'ffffffffffffffff', DAY, RUN);
    await publisher.idle();
    expect(calls).toBe(seen);
  });
});
