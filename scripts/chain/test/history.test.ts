import { describe, expect, test } from "bun:test";
import { RpcError, type FetchLike, type HttpResponse } from "@baton/chain";
import { createHistoryReader } from "../lib/history";
import { recordingSleep } from "./helpers";

type Answer = { readonly status: number; readonly body?: unknown; readonly retryAfter?: string } | "network-down";

function scripted(answers: readonly Answer[]): { readonly fetch: FetchLike; readonly methods: readonly string[] } {
  const methods: string[] = [];
  let n = 0;
  const fetch: FetchLike = async (_url, init) => {
    methods.push((JSON.parse(init.body) as { method: string }).method);
    const answer = answers[Math.min(n++, answers.length - 1)]!;
    if (answer === "network-down") throw new TypeError("fetch failed");
    const headers = new Map(answer.retryAfter === undefined ? [] : [["retry-after", answer.retryAfter]]);
    const response: HttpResponse = { status: answer.status, headers: { get: (k) => headers.get(k.toLowerCase()) ?? null }, text: async () => JSON.stringify(answer.body ?? {}) };
    return response;
  };
  return { fetch, methods };
}

const ok = (result: unknown): Answer => ({ status: 200, body: { jsonrpc: "2.0", id: 1, result } });

describe("createHistoryReader", () => {
  test("waits as Retry-After says on 429, backs off on a network error, then reads", async () => {
    const { fetch, methods } = scripted([{ status: 429, retryAfter: "2" }, "network-down", ok([{ signature: "sig", err: null }])]);
    const { sleep, delays } = recordingSleep();
    const reader = createHistoryReader({ url: "http://127.0.0.1:8899", fetch, sleep });
    expect(await reader.recentSignatures("State", 5)).toEqual([{ signature: "sig", err: null }]);
    expect(delays).toEqual([2000, 1000]);
    expect(methods).toEqual(["getSignaturesForAddress", "getSignaturesForAddress", "getSignaturesForAddress"]);
  });

  test("gives up after the last attempt", async () => {
    const { fetch } = scripted([{ status: 503 }]);
    const reader = createHistoryReader({ url: "http://127.0.0.1:8899", fetch, sleep: recordingSleep().sleep, maxAttempts: 3 });
    await expect(reader.recentSignatures("State", 5)).rejects.toBeInstanceOf(RpcError);
  });

  test("a JSON-RPC error or an HTTP 400 is final", async () => {
    const rpcError = scripted([{ status: 200, body: { jsonrpc: "2.0", id: 1, error: { code: -32602, message: "bad" } } }]);
    const badRequest = scripted([{ status: 400 }]);
    const { sleep } = recordingSleep();
    await expect(createHistoryReader({ url: "x", fetch: rpcError.fetch, sleep }).transactionBytes("s")).rejects.toThrow("bad");
    await expect(createHistoryReader({ url: "x", fetch: badRequest.fetch, sleep }).transactionBytes("s")).rejects.toThrow("HTTP 400");
    expect(rpcError.methods).toHaveLength(1);
  });

  test("reads a base64 transaction and its error, or null when unknown", async () => {
    const { sleep } = recordingSleep();
    const found = scripted([ok({ slot: 1, transaction: ["AQID", "base64"], meta: { err: { InstructionError: [0, "x"] } } })]);
    const missing = scripted([ok(null)]);
    const broken = scripted([ok({ slot: 1, transaction: "AQID" })]);
    expect(await createHistoryReader({ url: "x", fetch: found.fetch, sleep }).transactionBytes("s")).toEqual({
      bytes: new Uint8Array([1, 2, 3]),
      err: { InstructionError: [0, "x"] },
    });
    expect(await createHistoryReader({ url: "x", fetch: missing.fetch, sleep }).transactionBytes("s")).toBeNull();
    await expect(createHistoryReader({ url: "x", fetch: broken.fetch, sleep }).transactionBytes("s")).rejects.toBeInstanceOf(RpcError);
  });
});
