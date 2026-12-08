import { base64Decode } from "./base64";

export type HttpResponse = {
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  text(): Promise<string>;
};
export type FetchLike = (
  url: string,
  init: { readonly method: "POST"; readonly headers: Readonly<Record<string, string>>; readonly body: string },
) => Promise<HttpResponse>;

export type RpcOptions = {
  readonly url: string;
  readonly fetch?: FetchLike;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly random?: () => number;
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly maxRetryAfterMs?: number;
};

export type RpcErrorKind = "http" | "rpc" | "network" | "invalid-response";
export type RpcErrorDetails = { readonly status?: number | undefined; readonly code?: number | undefined; readonly data?: unknown };

export class RpcError extends Error {
  override readonly name = "RpcError";
  readonly status: number | undefined;
  readonly code: number | undefined;
  readonly data: unknown;
  constructor(
    readonly kind: RpcErrorKind,
    message: string,
    details: RpcErrorDetails = {},
  ) {
    super(message);
    this.status = details.status;
    this.code = details.code;
    this.data = details.data;
  }
}

export type AccountInfo = {
  readonly lamports: bigint;
  readonly owner: string;
  readonly executable: boolean;
  readonly data: Uint8Array;
};
export type LatestBlockhash = { readonly blockhash: string; readonly lastValidBlockHeight: number };
export type TokenAmount = { readonly amount: bigint; readonly decimals: number };
export type Simulation = {
  readonly err: unknown;
  readonly logs: readonly string[];
  readonly unitsConsumed: number | undefined;
  readonly accounts: readonly (AccountInfo | null)[];
};
export type SignatureStatus = {
  readonly slot: number;
  readonly err: unknown;
  readonly confirmationStatus: "processed" | "confirmed" | "finalized" | null;
};

export type RpcClient = {
  getLatestBlockhash(): Promise<LatestBlockhash>;
  getAccountInfo(address: string): Promise<AccountInfo | null>;
  getTokenAccountBalance(address: string): Promise<TokenAmount>;
  getMinimumBalanceForRentExemption(size: number): Promise<bigint>;
  simulateTransaction(transactionBase64: string, options?: { readonly accounts?: readonly string[] }): Promise<Simulation>;
  sendTransaction(transactionBase64: string): Promise<string>;
  getSignatureStatuses(signatures: readonly string[], searchTransactionHistory: boolean): Promise<readonly (SignatureStatus | null)[]>;
  getBlockHeight(): Promise<number>;
};

const CONFIRMED = { commitment: "confirmed" } as const;
const RETRYABLE_HTTP = new Set([429, 500, 502, 503, 504]);
const RATE_LIMITED = 429;

type Json = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

function invalid(what: string): RpcError {
  return new RpcError("invalid-response", `invalid RPC response: ${what}`);
}

function record(value: unknown, what: string): Json {
  if (!isRecord(value)) throw invalid(what);
  return value;
}

function safeInteger(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw invalid(what);
  return value;
}

function text(value: unknown, what: string): string {
  if (typeof value !== "string") throw invalid(what);
  return value;
}

function contextValue(result: unknown, what: string): unknown {
  const body = record(result, what);
  if (!("value" in body)) throw invalid(`${what}.value`);
  return body.value;
}

function accountInfo(value: unknown): AccountInfo | null {
  if (value === null) return null;
  const account = record(value, "account");
  const data = account.data;
  if (!Array.isArray(data) || data[1] !== "base64") throw invalid("account.data encoding");
  const bytes = base64Decode(text(data[0], "account.data"));
  if (!bytes.ok) throw invalid("account.data base64");
  if (typeof account.executable !== "boolean") throw invalid("account.executable");
  return {
    lamports: BigInt(safeInteger(account.lamports, "account.lamports")),
    owner: text(account.owner, "account.owner"),
    executable: account.executable,
    data: bytes.value,
  };
}

const CONFIRMATION_STATUSES = new Set(["processed", "confirmed", "finalized"]);

function signatureStatus(value: unknown): SignatureStatus | null {
  if (value === null) return null;
  const status = record(value, "status");
  const level = status.confirmationStatus ?? null;
  if (level !== null && (typeof level !== "string" || !CONFIRMATION_STATUSES.has(level))) throw invalid("confirmationStatus");
  return {
    slot: safeInteger(status.slot, "status.slot"),
    err: status.err ?? null,
    confirmationStatus: level as SignatureStatus["confirmationStatus"],
  };
}

function retryAfterMs(response: HttpResponse): number | undefined {
  const header = response.headers.get("retry-after");
  if (header === null || !/^\d+$/.test(header.trim())) return undefined;
  return Number(header.trim()) * 1000;
}

type Attempt = { readonly retry: true; readonly error: RpcError; readonly waitMs?: number } | { readonly retry: false; readonly result: unknown };

export function createRpcClient(options: RpcOptions): RpcClient {
  const fetchFn: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const maxAttempts = options.maxAttempts ?? 6;
  const baseDelayMs = options.baseDelayMs ?? 500;
  const maxDelayMs = options.maxDelayMs ?? 8000;
  const maxRetryAfterMs = options.maxRetryAfterMs ?? 30000;
  let nextId = 1;

  async function attempt(body: string): Promise<Attempt> {
    let response: HttpResponse;
    try {
      response = await fetchFn(options.url, { method: "POST", headers: { "content-type": "application/json" }, body });
    } catch (cause: unknown) {
      const reason = cause instanceof Error ? cause.message : "unknown";
      return { retry: true, error: new RpcError("network", `RPC unreachable: ${reason}`) };
    }
    if (RETRYABLE_HTTP.has(response.status)) {
      const error = new RpcError("http", `RPC HTTP ${response.status}`, { status: response.status });
      const waitMs = response.status === RATE_LIMITED ? retryAfterMs(response) : undefined;
      return waitMs === undefined ? { retry: true, error } : { retry: true, error, waitMs };
    }
    if (response.status !== 200) throw new RpcError("http", `RPC HTTP ${response.status}`, { status: response.status });
    let parsed: unknown;
    try {
      parsed = JSON.parse(await response.text());
    } catch {
      throw invalid("not JSON");
    }
    const reply = record(parsed, "body");
    if (isRecord(reply.error)) {
      const code = typeof reply.error.code === "number" ? reply.error.code : undefined;
      const message = typeof reply.error.message === "string" ? reply.error.message : "RPC error";
      const error = new RpcError("rpc", message, { code, data: reply.error.data });
      if (code === RATE_LIMITED) return { retry: true, error };
      throw error;
    }
    if (!("result" in reply)) throw invalid("no result");
    return { retry: false, result: reply.result };
  }

  async function call(method: string, params: readonly unknown[]): Promise<unknown> {
    const body = JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params });
    for (let n = 0; ; n++) {
      const outcome = await attempt(body);
      if (!outcome.retry) return outcome.result;
      if (n + 1 >= maxAttempts) throw outcome.error;
      const backoff = Math.min(maxDelayMs, baseDelayMs * 2 ** n) * (0.5 + 0.5 * random());
      await sleep(outcome.waitMs === undefined ? backoff : Math.min(outcome.waitMs, maxRetryAfterMs));
    }
  }

  return {
    async getLatestBlockhash() {
      const value = record(contextValue(await call("getLatestBlockhash", [CONFIRMED]), "getLatestBlockhash"), "value");
      return {
        blockhash: text(value.blockhash, "blockhash"),
        lastValidBlockHeight: safeInteger(value.lastValidBlockHeight, "lastValidBlockHeight"),
      };
    },
    async getAccountInfo(address) {
      const result = await call("getAccountInfo", [address, { encoding: "base64", ...CONFIRMED }]);
      return accountInfo(contextValue(result, "getAccountInfo"));
    },
    async getTokenAccountBalance(address) {
      const value = record(contextValue(await call("getTokenAccountBalance", [address, CONFIRMED]), "balance"), "value");
      const amount = text(value.amount, "amount");
      if (!/^\d+$/.test(amount)) throw invalid("amount");
      return { amount: BigInt(amount), decimals: safeInteger(value.decimals, "decimals") };
    },
    async getMinimumBalanceForRentExemption(size) {
      return BigInt(safeInteger(await call("getMinimumBalanceForRentExemption", [size, CONFIRMED]), "rent"));
    },
    async simulateTransaction(transactionBase64, simulateOptions = {}) {
      const config = {
        encoding: "base64",
        sigVerify: true,
        replaceRecentBlockhash: false,
        ...CONFIRMED,
        ...(simulateOptions.accounts === undefined
          ? {}
          : { accounts: { encoding: "base64", addresses: [...simulateOptions.accounts] } }),
      };
      const value = record(contextValue(await call("simulateTransaction", [transactionBase64, config]), "simulation"), "value");
      const logs = Array.isArray(value.logs) ? value.logs.map((line) => text(line, "log")) : [];
      const accounts = Array.isArray(value.accounts) ? value.accounts.map(accountInfo) : [];
      const units = value.unitsConsumed === undefined || value.unitsConsumed === null ? undefined : safeInteger(value.unitsConsumed, "units");
      return { err: value.err ?? null, logs, unitsConsumed: units, accounts };
    },
    async sendTransaction(transactionBase64) {
      const config = { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 0 };
      return text(await call("sendTransaction", [transactionBase64, config]), "signature");
    },
    async getSignatureStatuses(signatures, searchTransactionHistory) {
      const value = contextValue(await call("getSignatureStatuses", [[...signatures], { searchTransactionHistory }]), "statuses");
      if (!Array.isArray(value)) throw invalid("statuses");
      return value.map(signatureStatus);
    },
    async getBlockHeight() {
      return safeInteger(await call("getBlockHeight", [CONFIRMED]), "block height");
    },
  };
}
