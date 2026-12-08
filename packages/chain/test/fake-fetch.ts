import type { FetchLike, HttpResponse } from "../src/rpc";

export type Reply =
  | { readonly kind: "json"; readonly status?: number; readonly body: unknown; readonly headers?: Readonly<Record<string, string>> }
  | { readonly kind: "throw"; readonly error: Error };

export type RpcCall = { readonly method: string; readonly params: unknown };

export const result = (value: unknown): Reply => ({ kind: "json", body: { jsonrpc: "2.0", id: 1, result: value } });
export const rpcError = (code: number, message: string, data?: unknown): Reply => ({
  kind: "json",
  body: { jsonrpc: "2.0", id: 1, error: { code, message, ...(data === undefined ? {} : { data }) } },
});
export const tooMany = (retryAfter?: string): Reply => ({
  kind: "json",
  status: 429,
  body: { jsonrpc: "2.0", id: 1, error: { code: 429, message: "Too many requests for a specific RPC call" } },
  headers: retryAfter === undefined ? {} : { "retry-after": retryAfter },
});
export const networkDown = (): Reply => ({ kind: "throw", error: new TypeError("fetch failed") });

function response(reply: Extract<Reply, { kind: "json" }>): HttpResponse {
  const headers = new Map(Object.entries(reply.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status: reply.status ?? 200,
    headers: { get: (name: string) => headers.get(name.toLowerCase()) ?? null },
    text: async () => JSON.stringify(reply.body),
  };
}

// A fetch that answers from a script, per method or in order, and records every call.
export function scriptedFetch(script: (call: RpcCall, index: number) => Reply): {
  readonly fetch: FetchLike;
  readonly calls: readonly RpcCall[];
} {
  const calls: RpcCall[] = [];
  const fetch: FetchLike = async (_url, init) => {
    const body = JSON.parse(init.body) as { method: string; params: unknown };
    const call = { method: body.method, params: body.params };
    calls.push(call);
    const reply = script(call, calls.length - 1);
    if (reply.kind === "throw") throw reply.error;
    return response(reply);
  };
  return { fetch, calls };
}

export function recordingSleep(): { readonly sleep: (ms: number) => Promise<void>; readonly delays: readonly number[] } {
  const delays: number[] = [];
  return { sleep: async (ms) => void delays.push(ms), delays };
}
