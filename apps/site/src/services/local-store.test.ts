import { describe, expect, test } from 'bun:test';
import { createReplay, serializeLink, serializeReplay, sha256, toHex, utf8, type Replay, type WalletLink } from '@baton/engine';
import { passTheBaton } from '@baton/games/pass-the-baton';
import {
  backupKeyOf,
  createLocalLinkStore,
  createLocalReplayStore,
  createMemoryStorage,
  DEFAULT_LIMITS,
  LINKS_STORAGE_KEY,
  PRACTICE_STORAGE_KEY,
  REPLAYS_STORAGE_KEY,
  RUN_ID_HEX_CHARS,
  runIdOf,
  type KeyValueStorage,
} from './local-store';
import { DAY, player } from './test-support';

// The store never replays: any well-formed replay will do.
function replay(score: number, day = DAY, who = player(1)): Replay {
  return createReplay(passTheBaton.definition, { day, player: who, events: [], ticks: 3720, score, stateHash: '0'.repeat(64) });
}

describe('local replay store', () => {
  test('ids a run by the start of the SHA-256 of its canonical text', async () => {
    const store = createLocalReplayStore(createMemoryStorage());
    const run = replay(100);

    const stored = await store.publish(run);

    expect(stored.id).toBe(toHex(sha256(utf8(serializeReplay(run)))).slice(0, RUN_ID_HEX_CHARS));
    expect(stored.replay).toBe(serializeReplay(run));
  });

  test('gives each new run the next height and keeps a republished run as it was', async () => {
    const store = createLocalReplayStore(createMemoryStorage());

    const first = await store.publish(replay(100));
    const second = await store.publish(replay(200));
    const again = await store.publish(replay(100));

    expect([first.height, second.height, again.height]).toEqual([0, 1, 0]);
    expect(await store.list(DAY)).toHaveLength(2);
  });

  test('lists only the runs of the requested day', async () => {
    const store = createLocalReplayStore(createMemoryStorage());
    await store.publish(replay(100, DAY));
    await store.publish(replay(200, DAY + 1));

    const today = await store.list(DAY);

    expect(today.map((entry) => entry.height)).toEqual([0]);
  });

  test('survives a reload on the same storage', async () => {
    const storage = createMemoryStorage();
    await createLocalReplayStore(storage).publish(replay(100));

    const reopened = createLocalReplayStore(storage);
    const next = await reopened.publish(replay(200));

    expect((await reopened.list(DAY)).length).toBe(2);
    expect(next.height).toBe(1);
  });

  test('drops the oldest runs past the count limit, without reusing heights', async () => {
    const store = createLocalReplayStore(createMemoryStorage(), { maxRuns: 2, maxChars: 1_000_000 });
    for (const score of [1, 2, 3]) await store.publish(replay(score));

    const kept = await store.list(DAY);

    expect(kept.map((entry) => entry.height)).toEqual([1, 2]);
  });

  test('drops the oldest runs past the size limit but always keeps the newest', async () => {
    const size = serializeReplay(replay(1)).length;
    const store = createLocalReplayStore(createMemoryStorage(), { maxRuns: 100, maxChars: size * 2 });
    for (const score of [1, 2, 3, 4]) await store.publish(replay(score));

    const kept = await store.list(DAY);

    expect(kept.map((entry) => entry.height)).toEqual([2, 3]);
  });

  test('returns the newest run as the latest', async () => {
    const store = createLocalReplayStore(createMemoryStorage());
    expect(await store.latest()).toBeNull();
    await store.publish(replay(100));
    const newest = await store.publish(replay(200, DAY + 1));

    expect(await store.latest()).toEqual(newest);
  });

  test('reads corrupted storage as empty and drops malformed records', async () => {
    const storage = createMemoryStorage();
    storage.setItem(REPLAYS_STORAGE_KEY, '{not json');
    expect(await createLocalReplayStore(storage).list(DAY)).toEqual([]);

    const good = { id: 'a'.repeat(RUN_ID_HEX_CHARS), height: 7, day: DAY, replay: '{}' };
    storage.setItem(REPLAYS_STORAGE_KEY, JSON.stringify({ next: 0, runs: [good, { id: 'nope', height: -1 }] }));
    const store = createLocalReplayStore(storage);

    expect((await store.list(DAY)).map((entry) => entry.id)).toEqual([good.id]);
    expect((await store.publish(replay(100))).height).toBe(8);
  });

  test('keeps practice runs under their own key, apart from the daily runs', async () => {
    const storage = createMemoryStorage();
    const practice = createLocalReplayStore(storage, DEFAULT_LIMITS, PRACTICE_STORAGE_KEY);

    await practice.publish(replay(100));

    expect(PRACTICE_STORAGE_KEY).not.toBe(REPLAYS_STORAGE_KEY);
    expect(storage.getItem(REPLAYS_STORAGE_KEY)).toBeNull();
    expect(await createLocalReplayStore(storage).list(DAY)).toEqual([]);
    expect(await practice.list(DAY)).toHaveLength(1);
  });

  test('copies unreadable storage aside before writing over it, and says where', async () => {
    const storage = createMemoryStorage();
    storage.setItem(REPLAYS_STORAGE_KEY, '{not json');

    const receipt = await createLocalReplayStore(storage).file(replay(100));

    expect(receipt.recovered).toBe(backupKeyOf(REPLAYS_STORAGE_KEY));
    expect(storage.getItem(backupKeyOf(REPLAYS_STORAGE_KEY))).toBe('{not json');
    expect(await createLocalReplayStore(storage).list(DAY)).toEqual([receipt.stored]);
  });

  test('copies the storage aside when some records are unreadable', async () => {
    const storage = createMemoryStorage();
    const good = { id: 'a'.repeat(RUN_ID_HEX_CHARS), height: 7, day: DAY, replay: '{}' };
    const text = JSON.stringify({ next: 8, runs: [good, { id: 'nope', height: -1 }] });
    storage.setItem(REPLAYS_STORAGE_KEY, text);

    const receipt = await createLocalReplayStore(storage).file(replay(100));

    expect(receipt.recovered).toBe(backupKeyOf(REPLAYS_STORAGE_KEY));
    expect(storage.getItem(backupKeyOf(REPLAYS_STORAGE_KEY))).toBe(text);
  });

  test('files a healthy store without a copy', async () => {
    const storage = createMemoryStorage();
    const store = createLocalReplayStore(storage);
    await store.publish(replay(100));

    const receipt = await store.file(replay(200));

    expect(receipt.recovered).toBeNull();
    expect(storage.getItem(backupKeyOf(REPLAYS_STORAGE_KEY))).toBeNull();
  });

  test('never overwrites an earlier copy: it refuses to file instead', async () => {
    const storage = createMemoryStorage();
    storage.setItem(backupKeyOf(REPLAYS_STORAGE_KEY), 'older damage');
    storage.setItem(REPLAYS_STORAGE_KEY, '{newer damage');

    const attempt = createLocalReplayStore(storage).file(replay(100));

    await expect(attempt).rejects.toThrow(backupKeyOf(REPLAYS_STORAGE_KEY));
    expect(storage.getItem(backupKeyOf(REPLAYS_STORAGE_KEY))).toBe('older damage');
    expect(storage.getItem(REPLAYS_STORAGE_KEY)).toBe('{newer damage');
  });

  test('turns a full storage into a readable error', async () => {
    const full: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
      removeItem: () => undefined,
    };

    const attempt = createLocalReplayStore(full).publish(replay(100));

    await expect(attempt).rejects.toThrow('This browser refused to keep the run');
  });
});

describe('local link store', () => {
  const link = (day: number, wallet = player(2)): WalletLink => ({ format: 1, guest: player(1), wallet, day, signature: 'A'.repeat(85) + 'A' });

  test('keeps links under their own key, by day, ided like runs', async () => {
    const storage = createMemoryStorage();
    const links = createLocalLinkStore(storage);

    const receipt = await links.file(link(DAY));
    await links.file(link(DAY + 1));

    expect(receipt.stored).toEqual({ id: runIdOf(serializeLink(link(DAY))), height: 0, link: serializeLink(link(DAY)) });
    expect(await links.list(DAY)).toEqual([receipt.stored]);
    expect(storage.getItem(REPLAYS_STORAGE_KEY)).toBeNull();
    expect(JSON.parse(storage.getItem(LINKS_STORAGE_KEY) ?? '{}').runs).toBeUndefined();
  });

  test('keeps a link filed twice as it was, and survives a reload', async () => {
    const storage = createMemoryStorage();
    const first = await createLocalLinkStore(storage).file(link(DAY));

    const reopened = createLocalLinkStore(storage);
    const again = await reopened.file(link(DAY));
    const other = await reopened.file(link(DAY, player(3)));

    expect(again.stored).toEqual(first.stored);
    expect(other.stored.height).toBe(1);
  });

  test('copies unreadable link storage aside before writing over it', async () => {
    const storage = createMemoryStorage();
    storage.setItem(LINKS_STORAGE_KEY, '{oops');

    const receipt = await createLocalLinkStore(storage).file(link(DAY));

    expect(receipt.recovered).toBe(backupKeyOf(LINKS_STORAGE_KEY));
    expect(storage.getItem(backupKeyOf(LINKS_STORAGE_KEY))).toBe('{oops');
  });

  test('says in words when the browser refuses to keep a link', async () => {
    const full: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
      removeItem: () => undefined,
    };

    await expect(createLocalLinkStore(full).file(link(DAY))).rejects.toThrow('This browser refused to keep the wallet link');
  });
});
