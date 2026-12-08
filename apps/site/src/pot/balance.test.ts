import { describe, expect, test } from 'bun:test';
import { NETWORKS } from '../networks';
import { fetchPotBalance, potQuery, watchPotBalance, type BalanceQuery, type FetchLike, type PotReading } from './balance';

const OWNER = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const MINT = 'Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump';
const PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const QUERY: BalanceQuery = { rpcUrl: 'https://rpc.test', owner: OWNER, mint: MINT, tokenProgram: PROGRAM, decimals: 6 };

interface Call {
  readonly url: string;
  readonly body: unknown;
}

function tokenAccount(amount: string, overrides: { mint?: string; program?: string; decimals?: number } = {}): unknown {
  return {
    pubkey: 'BGocb4GEpbTFm8UFV2VsDSaBXHELPfAXrvd4vtt8QWrA',
    account: {
      data: {
        program: 'spl-token-2022',
        parsed: {
          info: {
            isNative: false,
            mint: overrides.mint ?? MINT,
            owner: OWNER,
            state: 'initialized',
            tokenAmount: { amount, decimals: overrides.decimals ?? 6, uiAmountString: amount },
          },
          type: 'account',
        },
        space: 182,
      },
      executable: false,
      lamports: 2_039_280,
      owner: overrides.program ?? PROGRAM,
      space: 182,
    },
  };
}

function rpcReply(value: readonly unknown[]): unknown {
  return { jsonrpc: '2.0', id: 1, result: { context: { slot: 1 }, value } };
}

function fakeFetch(replies: readonly (unknown | Error)[]): { readonly fetch: FetchLike; readonly calls: Call[] } {
  const calls: Call[] = [];
  let index = 0;
  const fetch: FetchLike = (url, init) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    const reply = replies[Math.min(index, replies.length - 1)];
    index++;
    if (reply instanceof Error) return Promise.reject(reply);
    return Promise.resolve(new Response(JSON.stringify(reply), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  };
  return { fetch, calls };
}

describe('fetchPotBalance', () => {
  test('asks getTokenAccountsByOwner for the owner, filtered on the mint, parsed', async () => {
    const { fetch, calls } = fakeFetch([rpcReply([tokenAccount('1250000500000')])]);

    await fetchPotBalance(QUERY, fetch);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://rpc.test');
    expect(calls[0]?.body).toEqual({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenAccountsByOwner',
      params: [OWNER, { mint: MINT }, { commitment: 'confirmed', encoding: 'jsonParsed' }],
    });
  });

  test('returns the raw amount as a bigint with the mint decimals', async () => {
    const { fetch } = fakeFetch([rpcReply([tokenAccount('1250000500000')])]);

    expect(await fetchPotBalance(QUERY, fetch)).toEqual({ raw: 1_250_000_500_000n, decimals: 6 });
  });

  test('adds up every token account of the owner for this mint', async () => {
    const { fetch } = fakeFetch([rpcReply([tokenAccount('1000000'), tokenAccount('2500000')])]);

    expect((await fetchPotBalance(QUERY, fetch)).raw).toBe(3_500_000n);
  });

  test('reads zero when the owner has no token account yet', async () => {
    const { fetch } = fakeFetch([rpcReply([])]);

    expect((await fetchPotBalance(QUERY, fetch)).raw).toBe(0n);
  });

  test('ignores accounts of another program, another mint or other decimals', async () => {
    const { fetch } = fakeFetch([
      rpcReply([
        tokenAccount('7000000'),
        tokenAccount('1', { program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }),
        tokenAccount('2', { mint: 'So11111111111111111111111111111111111111112' }),
        tokenAccount('3', { decimals: 9 }),
      ]),
    ]);

    expect((await fetchPotBalance(QUERY, fetch)).raw).toBe(7_000_000n);
  });

  test('throws on a JSON-RPC error', async () => {
    const { fetch } = fakeFetch([{ jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'Invalid param' } }]);

    expect(fetchPotBalance(QUERY, fetch)).rejects.toThrow('Invalid param');
  });

  test('throws on an HTTP error', async () => {
    const fetch: FetchLike = () => Promise.resolve(new Response('rate limited', { status: 429 }));

    expect(fetchPotBalance(QUERY, fetch)).rejects.toThrow('429');
  });

  test('throws on a reply without a value list', async () => {
    const { fetch } = fakeFetch([{ jsonrpc: '2.0', id: 1, result: { context: { slot: 1 } } }]);

    expect(fetchPotBalance(QUERY, fetch)).rejects.toThrow();
  });

  test('refuses an amount that is not a whole number', async () => {
    const { fetch } = fakeFetch([rpcReply([tokenAccount('12.5')])]);

    expect(fetchPotBalance(QUERY, fetch)).rejects.toThrow();
  });
});

// Verbatim reply of api.devnet.solana.com on 2026-12-08 for the devnet pot, which has no token account yet.
const DEVNET_EMPTY_POT_REPLY = { jsonrpc: '2.0', result: { context: { apiVersion: '4.5.0-rc.1', slot: 530781345 }, value: [] }, id: 1 };

describe('potQuery', () => {
  test('reads the devnet pot PDA on the devnet RPC, filtered on the test mint', () => {
    expect(potQuery(NETWORKS.devnet)).toEqual({
      rpcUrl: 'https://api.devnet.solana.com',
      owner: 'AzAi7oP8tnC1Yi3WKDk4XRb3HMttkjYEPh7tAQsmELSB',
      mint: '8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ',
      tokenProgram: PROGRAM,
      decimals: 6,
    });
  });

  test('gives no query while the network has no pot address', () => {
    expect(potQuery(NETWORKS.mainnet)).toBeNull();
  });
});

describe('the devnet pot before its first donation', () => {
  test('reads zero from the real devnet reply', async () => {
    const query = potQuery(NETWORKS.devnet);
    const { fetch } = fakeFetch([DEVNET_EMPTY_POT_REPLY]);

    expect(query).not.toBeNull();
    if (query !== null) expect(await fetchPotBalance(query, fetch)).toEqual({ raw: 0n, decimals: 6 });
  });

  test('shows a clean zero, not an error', async () => {
    const { fetch } = fakeFetch([DEVNET_EMPTY_POT_REPLY]);
    const readings: PotReading[] = [];

    watchPotBalance({ query: potQuery(NETWORKS.devnet), fetch, intervalMs: 60_000, every: fakeTimers().every, onReading: (reading) => readings.push(reading) });
    await settle();

    expect(readings).toEqual([{ kind: 'loading' }, { kind: 'ok', amount: { raw: 0n, decimals: 6 } }]);
  });
});

interface FakeTimers {
  readonly every: (callback: () => void, ms: number) => () => void;
  readonly tick: () => void;
  readonly intervals: () => readonly number[];
  readonly active: () => number;
}

function fakeTimers(): FakeTimers {
  const timers = new Map<number, { callback: () => void; ms: number }>();
  let nextId = 0;
  return {
    every: (callback, ms) => {
      const id = nextId++;
      timers.set(id, { callback, ms });
      return () => timers.delete(id);
    },
    tick: () => {
      for (const timer of [...timers.values()]) timer.callback();
    },
    intervals: () => [...timers.values()].map((timer) => timer.ms),
    active: () => timers.size,
  };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('watchPotBalance', () => {
  test('reads nothing and makes no call while the pot has no address', () => {
    const { fetch, calls } = fakeFetch([rpcReply([])]);
    const timers = fakeTimers();
    const readings: PotReading[] = [];

    watchPotBalance({ query: null, fetch, intervalMs: 60_000, every: timers.every, onReading: (reading) => readings.push(reading) });

    expect(readings).toEqual([{ kind: 'unset' }]);
    expect(calls).toHaveLength(0);
    expect(timers.active()).toBe(0);
  });

  test('loads, then reports the balance', async () => {
    const { fetch } = fakeFetch([rpcReply([tokenAccount('42000000')])]);
    const readings: PotReading[] = [];

    watchPotBalance({ query: QUERY, fetch, intervalMs: 60_000, every: fakeTimers().every, onReading: (reading) => readings.push(reading) });
    await settle();

    expect(readings).toEqual([{ kind: 'loading' }, { kind: 'ok', amount: { raw: 42_000_000n, decimals: 6 } }]);
  });

  test('refreshes on the given interval', async () => {
    const { fetch, calls } = fakeFetch([rpcReply([tokenAccount('1000000')]), rpcReply([tokenAccount('3000000')])]);
    const timers = fakeTimers();
    const readings: PotReading[] = [];

    watchPotBalance({ query: QUERY, fetch, intervalMs: 60_000, every: timers.every, onReading: (reading) => readings.push(reading) });
    await settle();
    timers.tick();
    await settle();

    expect(timers.intervals()).toEqual([60_000]);
    expect(calls).toHaveLength(2);
    expect(readings.at(-1)).toEqual({ kind: 'ok', amount: { raw: 3_000_000n, decimals: 6 } });
  });

  test('keeps the last good balance when a refresh fails', async () => {
    const { fetch } = fakeFetch([rpcReply([tokenAccount('5000000')]), new TypeError('Failed to fetch')]);
    const timers = fakeTimers();
    const readings: PotReading[] = [];

    watchPotBalance({ query: QUERY, fetch, intervalMs: 60_000, every: timers.every, onReading: (reading) => readings.push(reading) });
    await settle();
    timers.tick();
    await settle();

    expect(readings.at(-1)).toEqual({ kind: 'error', last: { raw: 5_000_000n, decimals: 6 } });
  });

  test('reports an error with no balance when the first read fails', async () => {
    const { fetch } = fakeFetch([new TypeError('Failed to fetch')]);
    const readings: PotReading[] = [];

    watchPotBalance({ query: QUERY, fetch, intervalMs: 60_000, every: fakeTimers().every, onReading: (reading) => readings.push(reading) });
    await settle();

    expect(readings.at(-1)).toEqual({ kind: 'error', last: null });
  });

  test('stops refreshing and drops late replies once stopped', async () => {
    const { fetch, calls } = fakeFetch([rpcReply([tokenAccount('1000000')])]);
    const timers = fakeTimers();
    const readings: PotReading[] = [];

    const stop = watchPotBalance({ query: QUERY, fetch, intervalMs: 60_000, every: timers.every, onReading: (reading) => readings.push(reading) });
    stop();
    await settle();

    expect(timers.active()).toBe(0);
    expect(calls).toHaveLength(1);
    expect(readings).toEqual([{ kind: 'loading' }]);
  });
});
