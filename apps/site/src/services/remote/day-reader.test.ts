import { describe, expect, test } from 'bun:test';
import { DEFAULT_GATEWAYS, type DaySource } from '@baton/storage';
import { DAY, NOON, player } from '../test-support';
import { buildItem } from './deposit-build';
import { dayReader, remoteDayOf, TODAY_TTL_MS, type DayReaderDeps } from './day-reader';
import { fakeArweave, type FakeArweave } from './fake-arweave';
import { runText } from './test-runs';
import { sendItem } from './turbo-send';

const POW_BITS = 4;
const HOUR_MS = 3_600_000;

interface Clock {
  now: number;
}

async function deposit(arweave: FakeArweave, text: string): Promise<string> {
  const item = await buildItem({ kind: 'replay', text, network: 'devnet', powBits: POW_BITS });
  const sent = await sendItem(item, arweave.fetch);
  if (!sent.ok) throw new Error(sent.message);
  return item.id;
}

function setup(clock: Clock = { now: NOON }, overrides: Partial<DayReaderDeps> = {}) {
  const arweave = fakeArweave({ now: () => clock.now });
  const read = dayReader({ network: 'devnet', fetch: arweave.fetch, now: () => clock.now, powBits: POW_BITS, ...overrides });
  return { arweave, read, clock };
}

const blockQueries = (requests: readonly string[]): number => requests.filter((r) => r.endsWith('/graphql')).length;

describe('reading a day from Arweave', () => {
  test('lists the runs of today in a block, before the day is over', async () => {
    const { arweave, read } = setup();
    const id = await deposit(arweave, runText(player(1)));
    arweave.mine();

    const day = await read(DAY);

    expect(day.replays.map((entry) => [entry.id, entry.replay])).toEqual([[id, runText(player(1))]]);
    expect(day.replays[0]?.height).toBe(arweave.items.get(id)?.height ?? -1);
  });

  test('leaves out a run that waits for its block', async () => {
    const { arweave, read } = setup();
    await deposit(arweave, runText(player(1)));

    expect((await read(DAY)).replays).toEqual([]);
  });

  test('reads a finished day as the gateways tell it', async () => {
    const clock = { now: NOON };
    const { arweave, read } = setup(clock);
    const id = await deposit(arweave, runText(player(1)));
    arweave.mine();
    clock.now = NOON + 24 * HOUR_MS;

    expect((await read(DAY)).replays.map((entry) => entry.id)).toEqual([id]);
  });

  test('asks the gateways once a minute, however often the board refreshes', async () => {
    const clock = { now: NOON };
    const { arweave, read } = setup(clock);
    await Promise.all([read(DAY), read(DAY)]);
    const once = arweave.requests.length;
    await read(DAY);

    expect(arweave.requests.length).toBe(once);
    clock.now += TODAY_TTL_MS;
    await read(DAY);
    expect(arweave.requests.length).toBeGreaterThan(once);
  });

  test('the next read of the day asks a few blocks, and no run it already holds', async () => {
    const clock = { now: NOON };
    const { arweave, read } = setup(clock);
    const id = await deposit(arweave, runText(player(1)));
    arweave.mine();
    await read(DAY);
    const first = [...arweave.requests];
    arweave.requests.length = 0;
    clock.now += 5 * TODAY_TTL_MS;

    expect((await read(DAY)).replays.map((entry) => entry.id)).toEqual([id]);
    expect(blockQueries(arweave.requests)).toBeLessThan(blockQueries(first) / 3);
    expect(arweave.requests.filter((r) => r.includes('/raw/'))).toEqual([]);
    expect(first.filter((r) => r.includes('/raw/'))).toHaveLength(1);
  });

  test('fails when no gateway answers, so the board can say so', async () => {
    const { arweave, read } = setup();
    for (const gateway of DEFAULT_GATEWAYS) arweave.takeDown(new URL(gateway).origin);

    await expect(read(DAY)).rejects.toThrow('Arweave did not answer.');
  });

  test('one gateway down is enough to read the day from the other, and the day says it was read in part', async () => {
    const { arweave, read } = setup();
    const id = await deposit(arweave, runText(player(1)));
    arweave.mine();
    const down = new URL(DEFAULT_GATEWAYS[0] ?? '').origin;
    arweave.takeDown(down);

    const day = await read(DAY);

    expect(day.replays.map((entry) => entry.id)).toEqual([id]);
    expect(day.complete).toBe(false);
    expect(day.saturated).toBe(false);
    expect(new Set(day.gateways.filter((report) => report.error !== null).map((report) => new URL(report.gateway).origin))).toEqual(new Set([down]));
  });

  test('a day every gateway lists in full is complete', async () => {
    const { arweave, read } = setup();
    await deposit(arweave, runText(player(1)));
    arweave.mine();

    const day = await read(DAY);

    expect(day.complete).toBe(true);
    expect(day.gateways.every((report) => report.error === null)).toBe(true);
  });
});

const source = (overrides: Partial<DaySource>): DaySource => ({
  day: DAY,
  network: 'devnet',
  replays: [],
  links: [],
  rejected: [],
  disagreements: [],
  gateways: [{ gateway: 'https://arweave.net', kind: 'replay', items: 0, pages: 1, error: null, saturated: false, malformed: 0 }],
  saturated: false,
  complete: true,
  ...overrides,
});

describe('what the board takes from a read of the day', () => {
  test('a saturated day comes back saturated, never as an empty day', () => {
    expect(remoteDayOf(source({ saturated: true, complete: false }))).toMatchObject({ replays: [], links: [], saturated: true, complete: false });
  });
});
