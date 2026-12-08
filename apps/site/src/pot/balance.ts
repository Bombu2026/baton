import type { NetworkConfig } from '../networks';
import type { TokenAmount } from '../services/types';

// Reads the pot's $BATON balance from a public RPC with getTokenAccountsByOwner (jsonParsed).
// Shape checked against solana.com/docs/rpc/http/gettokenaccountsbyowner.

export interface BalanceQuery {
  readonly rpcUrl: string;
  readonly owner: string;
  readonly mint: string;
  readonly tokenProgram: string;
  readonly decimals: number;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export type PotReading =
  | { readonly kind: 'unset' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ok'; readonly amount: TokenAmount }
  | { readonly kind: 'error'; readonly last: TokenAmount | null };

export interface WatchOptions {
  /** Null while the pot has no address: no call is ever made. */
  readonly query: BalanceQuery | null;
  readonly fetch: FetchLike;
  readonly intervalMs: number;
  readonly onReading: (reading: PotReading) => void;
  /** Repeats `callback` every `ms` and returns a cancel function. */
  readonly every: (callback: () => void, ms: number) => () => void;
}

/** The pot's balance query on `network`. Null while the network has no pot address: nothing is read. */
export function potQuery(network: NetworkConfig): BalanceQuery | null {
  if (network.potAddress === null) return null;
  return { rpcUrl: network.rpcUrl, owner: network.potAddress, mint: network.mint, tokenProgram: network.tokenProgram, decimals: network.decimals };
}

const WHOLE_NUMBER = /^\d+$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function field(value: unknown, ...path: readonly string[]): unknown {
  return path.reduce<unknown>((node, key) => (isObject(node) ? node[key] : undefined), value);
}

// The RPC is outside the program: anything that is not a token account of this mint, under this
// program and with these decimals, does not count.
function accountAmount(item: unknown, query: BalanceQuery): bigint {
  if (field(item, 'account', 'owner') !== query.tokenProgram) return 0n;
  const info = field(item, 'account', 'data', 'parsed', 'info');
  if (field(info, 'mint') !== query.mint) return 0n;
  if (field(info, 'tokenAmount', 'decimals') !== query.decimals) return 0n;
  const amount = field(info, 'tokenAmount', 'amount');
  if (typeof amount !== 'string' || !WHOLE_NUMBER.test(amount)) throw new Error('The RPC sent a token amount that is not a whole number.');
  return BigInt(amount);
}

export async function fetchPotBalance(query: BalanceQuery, fetchFn: FetchLike, signal?: AbortSignal): Promise<TokenAmount> {
  const response = await fetchFn(query.rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenAccountsByOwner',
      params: [query.owner, { mint: query.mint }, { commitment: 'confirmed', encoding: 'jsonParsed' }],
    }),
    ...(signal === undefined ? {} : { signal }),
  });
  if (!response.ok) throw new Error(`The RPC answered HTTP ${response.status}.`);
  const reply: unknown = await response.json();
  const error = field(reply, 'error', 'message');
  if (typeof error === 'string') throw new Error(`The RPC refused the request: ${error}`);
  const accounts = field(reply, 'result', 'value');
  if (!Array.isArray(accounts)) throw new Error('The RPC reply has no account list.');
  const raw = accounts.reduce<bigint>((sum, item: unknown) => sum + accountAmount(item, query), 0n);
  return { raw, decimals: query.decimals };
}

/** Reads the balance now, then every `intervalMs`. Returns a stop function. */
export function watchPotBalance(options: WatchOptions): () => void {
  const { query } = options;
  if (query === null) {
    options.onReading({ kind: 'unset' });
    return () => undefined;
  }
  let stopped = false;
  let last: TokenAmount | null = null;
  let inFlight: AbortController | null = null;

  const read = (): void => {
    inFlight?.abort();
    const controller = new AbortController();
    inFlight = controller;
    fetchPotBalance(query, options.fetch, controller.signal).then(
      (amount) => {
        if (stopped || controller.signal.aborted) return;
        last = amount;
        options.onReading({ kind: 'ok', amount });
      },
      () => {
        if (stopped || controller.signal.aborted) return;
        options.onReading({ kind: 'error', last });
      },
    );
  };

  options.onReading({ kind: 'loading' });
  read();
  const cancel = options.every(read, options.intervalMs);
  return () => {
    stopped = true;
    cancel();
    inFlight?.abort();
  };
}
