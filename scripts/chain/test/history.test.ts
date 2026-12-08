import { describe, expect, test } from "bun:test";
import { addressToBase58, RpcError, type FetchLike, type HttpResponse } from "@baton/chain";
import { createHistoryReader, findPayment, type HistoryReader, type SignatureInfo } from "../lib/history";
import { payoutWindow } from "../lib/window";
import { DAY, recordingSleep, testKeys } from "./helpers";

type Answer = { readonly status: number; readonly body?: unknown; readonly retryAfter?: string } | "network-down";

function scripted(answers: readonly Answer[]): { readonly fetch: FetchLike; readonly methods: readonly string[]; readonly params: readonly unknown[] } {
  const methods: string[] = [];
  const params: unknown[] = [];
  let n = 0;
  const fetch: FetchLike = async (_url, init) => {
    const body = JSON.parse(init.body) as { method: string; params: unknown };
    methods.push(body.method);
    params.push(body.params);
    const answer = answers[Math.min(n++, answers.length - 1)]!;
    if (answer === "network-down") throw new TypeError("fetch failed");
    const headers = new Map(answer.retryAfter === undefined ? [] : [["retry-after", answer.retryAfter]]);
    const response: HttpResponse = { status: answer.status, headers: { get: (k) => headers.get(k.toLowerCase()) ?? null }, text: async () => JSON.stringify(answer.body ?? {}) };
    return response;
  };
  return { fetch, methods, params };
}

const ok = (result: unknown): Answer => ({ status: 200, body: { jsonrpc: "2.0", id: 1, result } });

describe("createHistoryReader", () => {
  test("waits as Retry-After says on 429, backs off on a network error, then reads", async () => {
    const { fetch, methods } = scripted([{ status: 429, retryAfter: "2" }, "network-down", ok([{ signature: "sig", err: null }])]);
    const { sleep, delays } = recordingSleep();
    const reader = createHistoryReader({ url: "http://127.0.0.1:8899", fetch, sleep });
    expect(await reader.recentSignatures("State", 5)).toEqual([{ signature: "sig", err: null, blockTime: null }]);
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

describe("history pages (CHAIN-06)", () => {
  test("asks for the page before a signature and reads blockTime", async () => {
    const { fetch, params } = scripted([ok([{ signature: "b", err: null, blockTime: 1_796_700_000 }])]);
    const reader = createHistoryReader({ url: "x", fetch, sleep: recordingSleep().sleep });
    expect(await reader.recentSignatures("State", 100, "a")).toEqual([{ signature: "b", err: null, blockTime: 1_796_700_000n }]);
    expect(params[0]).toEqual(["State", { limit: 100, commitment: "confirmed", before: "a" }]);
  });

  type Endless = { readonly reader: HistoryReader; readonly pages: { limit: number; before: string | undefined }[]; readonly reads: () => number };

  // A State whose history never ends, every entry at `blockTime`, none of them a pay.
  function endless(blockTime: bigint | null): Endless {
    const pages: { limit: number; before: string | undefined }[] = [];
    let reads = 0;
    let n = 0;
    const reader: HistoryReader = {
      recentSignatures: async (_address, limit, before) => {
        pages.push({ limit, before });
        return Array.from({ length: limit }, (): SignatureInfo => ({ signature: `sig-${n++}`, err: null, blockTime }));
      },
      transactionBytes: async () => {
        reads++;
        return null;
      },
    };
    return { reader, pages, reads: () => reads };
  }

  const search = async (history: Endless) => {
    const { config } = await testKeys();
    return findPayment(history.reader, config, addressToBase58(config.state), DAY);
  };

  test("pages back with `before` inside the window, and stops at 1,000 signatures", async () => {
    const history = endless(payoutWindow(DAY).open + 60n);
    expect(await search(history)).toBeNull();
    expect(history.pages).toHaveLength(10);
    expect(history.pages.every((p) => p.limit === 100)).toBe(true);
    expect(history.pages.map((p) => p.before)).toEqual([undefined, ...Array.from({ length: 9 }, (_, i) => `sig-${(i + 1) * 100 - 1}`)]);
    expect(history.reads()).toBe(1_000);
  });

  test("stops at the first entry older than the window, without reading it", async () => {
    const history = endless(payoutWindow(DAY).open - 3_600n);
    expect(await search(history)).toBeNull();
    expect([history.pages.length, history.reads()]).toEqual([1, 0]);
  });

  test("skips without reading the entries after the window, still bounded", async () => {
    const history = endless(payoutWindow(DAY).end + 3_600n);
    expect(await search(history)).toBeNull();
    expect([history.pages.length, history.reads()]).toEqual([10, 0]);
  });

  test("reads entries without blockTime", async () => {
    const history = endless(null);
    expect(await search(history)).toBeNull();
    expect(history.reads()).toBe(1_000);
  });
});
