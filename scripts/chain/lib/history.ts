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

// The two history reads `watch` needs and @baton/chain does not offer yet:
// getSignaturesForAddress and getTransaction, in base64, at `confirmed`. Same retry rules as
// the chain client: 429, 500 and 502 to 504, network errors; Retry-After in seconds.

export type SignatureInfo = { readonly signature: string; readonly err: unknown };
export type HistoryReader = {
  readonly recentSignatures: (address: string, limit: number) => Promise<readonly SignatureInfo[]>;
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

type Json = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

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
    async recentSignatures(address, limit) {
      const result = await call("getSignaturesForAddress", [address, { limit, commitment: "confirmed" }]);
      if (!Array.isArray(result)) throw new RpcError("invalid-response", "getSignaturesForAddress: not a list");
      return result.filter(isRecord).map((entry) => ({ signature: String(entry.signature), err: entry.err ?? null }));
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

// The successful `pay` of `day` among the latest transactions that touched State. Versioned or
// unreadable transactions (anyone may add State as a read-only key) are skipped.
export async function findPayment(history: HistoryReader, config: ClusterConfig, stateAddress: string, day: bigint, limit: number): Promise<FoundPayment | null> {
  for (const entry of await history.recentSignatures(stateAddress, limit)) {
    if (entry.err !== null) continue;
    const found = await history.transactionBytes(entry.signature);
    if (found === null || found.err !== null) continue;
    const tx = deserializeTransaction(found.bytes);
    if (!tx.ok) continue;
    const pay = payOf(tx.value, config, day);
    if (pay !== null) return { signature: entry.signature, ...pay };
  }
  return null;
}
