import {
  ABI_INSTRUCTIONS,
  addressEquals,
  base64Decode,
  deserializeTransaction,
  RpcError,
  type Address,
  type ClusterConfig,
  type FetchLike,
  type Transaction,
} from "@baton/chain";
import { payoutWindow } from "./window";

// The two history reads `watch` and `pay` need and @baton/chain does not offer yet:
// getSignaturesForAddress and getTransaction, in base64, at `confirmed`. Same retry rules as
// the chain client: 429, 500 and 502 to 504, network errors; Retry-After in seconds.

export type SignatureInfo = { readonly signature: string; readonly err: unknown; readonly blockTime: bigint | null };
export type HistoryReader = {
  /** Newest first; with `before`, the page that follows that signature. */
  readonly recentSignatures: (address: string, limit: number, before?: string) => Promise<readonly SignatureInfo[]>;
  readonly transactionBytes: (signature: string) => Promise<{ readonly bytes: Uint8Array; readonly err: unknown } | null>;
};
export type HistoryOptions = {
  readonly url: string;
  readonly fetch?: FetchLike;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly maxAttempts?: number;
};
export type FoundPayment = { readonly signature: string; readonly destination: Address; readonly memo: string };

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const MAX_DELAY_MS = 8_000;
const MAX_RETRY_AFTER_MS = 30_000;
const BASE_DELAY_MS = 500;
const DESTINATION_INDEX = (ABI_INSTRUCTIONS.find((i) => i.name === "pay")?.accounts ?? []).findIndex((a) => a.name === "destination");
const PAY_DISCRIMINATOR = ABI_INSTRUCTIONS.find((i) => i.name === "pay")?.discriminator;
const DAY_END = 9;
export const HISTORY_PAGE = 100;
// The bound of one search: a flood of transactions on State costs at most this many reads.
export const MAX_HISTORY_SIGNATURES = 1_000;
// blockTime and the Clock the program reads may differ a little: the window is widened by this.
const CLOCK_MARGIN_SECONDS = 600n;

type Json = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const blockTimeOf = (value: unknown): bigint | null => (typeof value === "number" && Number.isSafeInteger(value) ? BigInt(value) : null);

export function createHistoryReader(options: HistoryOptions): HistoryReader {
  const fetchFn: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const maxAttempts = options.maxAttempts ?? 5;

  async function call(method: string, params: readonly unknown[]): Promise<unknown> {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
    for (let n = 1; ; n++) {
      let waitMs = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (n - 1));
      try {
        const response = await fetchFn(options.url, { method: "POST", headers: { "content-type": "application/json" }, body });
        if (response.status === 200) {
          const reply: unknown = JSON.parse(await response.text());
          if (!isRecord(reply)) throw new RpcError("invalid-response", `${method}: invalid response`);
          if (isRecord(reply.error)) throw new RpcError("rpc", `${method}: ${String(reply.error.message)}`, { code: Number(reply.error.code) });
          return reply.result;
        }
        if (!RETRYABLE.has(response.status) || n >= maxAttempts) throw new RpcError("http", `${method}: HTTP ${response.status}`, { status: response.status });
        const retryAfter = response.headers.get("retry-after")?.trim();
        if (retryAfter !== undefined && /^\d+$/.test(retryAfter)) waitMs = Math.min(Number(retryAfter) * 1000, MAX_RETRY_AFTER_MS);
      } catch (error: unknown) {
        if (error instanceof RpcError || n >= maxAttempts) throw error;
      }
      await sleep(waitMs);
    }
  }

  return {
    async recentSignatures(address, limit, before) {
      const config = { limit, commitment: "confirmed", ...(before === undefined ? {} : { before }) };
      const result = await call("getSignaturesForAddress", [address, config]);
      if (!Array.isArray(result)) throw new RpcError("invalid-response", "getSignaturesForAddress: not a list");
      return result.filter(isRecord).map((entry) => ({ signature: String(entry.signature), err: entry.err ?? null, blockTime: blockTimeOf(entry.blockTime) }));
    },
    async transactionBytes(signature) {
      const config = { encoding: "base64", commitment: "confirmed", maxSupportedTransactionVersion: 0 };
      const result = await call("getTransaction", [signature, config]);
      if (result === null) return null;
      if (!isRecord(result) || !Array.isArray(result.transaction) || typeof result.transaction[0] !== "string") {
        throw new RpcError("invalid-response", "getTransaction: no base64 transaction");
      }
      const bytes = base64Decode(result.transaction[0]);
      if (!bytes.ok) throw new RpcError("invalid-response", "getTransaction: invalid base64");
      return { bytes: bytes.value, err: isRecord(result.meta) ? (result.meta.err ?? null) : null };
    },
  };
}

function payOf(tx: Transaction, config: ClusterConfig, day: bigint): Omit<FoundPayment, "signature"> | null {
  const keys = tx.message.accountKeys;
  for (const ix of tx.message.instructions) {
    const program = keys[ix.programIdIndex];
    if (program === undefined || !addressEquals(program, config.programId)) continue;
    if (ix.data[0] !== PAY_DISCRIMINATOR || ix.data.length <= DAY_END) continue;
    const paidDay = new DataView(ix.data.buffer, ix.data.byteOffset, ix.data.byteLength).getBigUint64(1, true);
    const destination = keys[ix.accountIndexes[DESTINATION_INDEX] ?? -1];
    if (paidDay !== day || destination === undefined) continue;
    return { destination, memo: new TextDecoder().decode(ix.data.slice(DAY_END)) };
  }
  return null;
}

async function payIn(history: HistoryReader, config: ClusterConfig, day: bigint, entry: SignatureInfo): Promise<FoundPayment | null> {
  if (entry.err !== null) return null;
  const found = await history.transactionBytes(entry.signature);
  if (found === null || found.err !== null) return null;
  const tx = deserializeTransaction(found.bytes);
  if (!tx.ok) return null;
  const pay = payOf(tx.value, config, day);
  return pay === null ? null : { signature: entry.signature, ...pay };
}

// The successful `pay` of `day` in the history of State, newest first, page by page. The program
// takes it only inside the payout window: the search ends at the first transaction older than
// the window, and skips unread those after it. Versioned or unreadable transactions (anyone may
// add State as a read-only key) are skipped. At most `maxSignatures` are looked at.
export async function findPayment(
  history: HistoryReader,
  config: ClusterConfig,
  stateAddress: string,
  day: bigint,
  maxSignatures: number = MAX_HISTORY_SIGNATURES,
): Promise<FoundPayment | null> {
  const { open, end } = payoutWindow(day);
  const earliest = open - CLOCK_MARGIN_SECONDS;
  const latest = end + CLOCK_MARGIN_SECONDS;
  let before: string | undefined;
  for (let seen = 0; seen < maxSignatures; ) {
    const limit = Math.min(HISTORY_PAGE, maxSignatures - seen);
    const page = await history.recentSignatures(stateAddress, limit, before);
    for (const entry of page) {
      if (entry.blockTime !== null && entry.blockTime < earliest) return null;
      const pay = entry.blockTime !== null && entry.blockTime >= latest ? null : await payIn(history, config, day, entry);
      if (pay !== null) return pay;
    }
    if (page.length < limit) return null;
    seen += page.length;
    before = page.at(-1)?.signature;
  }
  return null;
}
