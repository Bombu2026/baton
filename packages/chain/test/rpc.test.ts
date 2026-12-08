import { describe, expect, test } from "bun:test";
import { createRpcClient, RpcError } from "../src/rpc";
import { networkDown, recordingSleep, result, rpcError, scriptedFetch, tooMany, type Reply, type RpcCall } from "./fake-fetch";

const URL = "http://127.0.0.1:8899";

function client(script: (call: RpcCall, index: number) => Reply, maxAttempts = 5) {
  const fake = scriptedFetch(script);
  const clock = recordingSleep();
  const rpc = createRpcClient({ url: URL, fetch: fake.fetch, sleep: clock.sleep, random: () => 1, maxAttempts });
  return { rpc, calls: fake.calls, delays: clock.delays };
}

describe("JSON-RPC requests", () => {
  test("getLatestBlockhash asks for confirmed and returns the last valid height", async () => {
    const { rpc, calls } = client(() => result({ context: { slot: 9 }, value: { blockhash: "abc", lastValidBlockHeight: 150 } }));
    expect(await rpc.getLatestBlockhash()).toEqual({ blockhash: "abc", lastValidBlockHeight: 150 });
    expect(calls).toEqual([{ method: "getLatestBlockhash", params: [{ commitment: "confirmed" }] }]);
  });

  test("getAccountInfo asks for base64 and decodes the bytes", async () => {
    const { rpc, calls } = client(() =>
      result({ context: { slot: 1 }, value: { data: ["AQID", "base64"], executable: false, lamports: 1461600, owner: "Own", space: 3 } }),
    );
    expect(await rpc.getAccountInfo("Acc")).toEqual({ data: new Uint8Array([1, 2, 3]), executable: false, lamports: 1461600n, owner: "Own" });
    expect(calls[0]!.params).toEqual(["Acc", { encoding: "base64", commitment: "confirmed" }]);
  });

  test("getAccountInfo returns null for a missing account", async () => {
    const { rpc } = client(() => result({ context: { slot: 1 }, value: null }));
    expect(await rpc.getAccountInfo("Acc")).toBeNull();
  });

  test("getTokenAccountBalance keeps a u64 amount exact", async () => {
    const { rpc } = client(() =>
      result({ context: { slot: 1 }, value: { amount: "18446744073709551615", decimals: 6, uiAmount: 1.8e13, uiAmountString: "x" } }),
    );
    expect(await rpc.getTokenAccountBalance("Ata")).toEqual({ amount: 18446744073709551615n, decimals: 6 });
  });

  test("getMinimumBalanceForRentExemption returns lamports as bigint", async () => {
    const { rpc, calls } = client(() => result(1513840));
    expect(await rpc.getMinimumBalanceForRentExemption(170)).toBe(1513840n);
    expect(calls[0]!.params).toEqual([170, { commitment: "confirmed" }]);
  });

  test("simulateTransaction verifies signatures in base64 and returns the requested accounts", async () => {
    const { rpc, calls } = client(() =>
      result({
        context: { slot: 1 },
        value: {
          err: null,
          logs: ["Program log: ok"],
          unitsConsumed: 41234,
          accounts: [{ data: ["AA==", "base64"], executable: false, lamports: 5, owner: "Tok" }, null],
        },
      }),
    );
    const sim = await rpc.simulateTransaction("dHg=", { accounts: ["A", "B"] });
    expect(sim).toEqual({
      err: null,
      logs: ["Program log: ok"],
      unitsConsumed: 41234,
      accounts: [{ data: new Uint8Array([0]), executable: false, lamports: 5n, owner: "Tok" }, null],
    });
    expect(calls[0]!.params).toEqual([
      "dHg=",
      {
        encoding: "base64",
        sigVerify: true,
        replaceRecentBlockhash: false,
        commitment: "confirmed",
        accounts: { encoding: "base64", addresses: ["A", "B"] },
      },
    ]);
  });

  test("sendTransaction sends base64 with preflight and no node retries", async () => {
    const { rpc, calls } = client(() => result("5igSig"));
    expect(await rpc.sendTransaction("dHg=")).toBe("5igSig");
    expect(calls[0]!.params).toEqual([
      "dHg=",
      { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 0 },
    ]);
  });

  test("getSignatureStatuses passes searchTransactionHistory explicitly", async () => {
    const { rpc, calls } = client(() =>
      result({ context: { slot: 1 }, value: [{ slot: 7, confirmations: 0, err: null, confirmationStatus: "confirmed" }, null] }),
    );
    expect(await rpc.getSignatureStatuses(["s1", "s2"], true)).toEqual([
      { slot: 7, err: null, confirmationStatus: "confirmed" },
      null,
    ]);
    expect(calls[0]!.params).toEqual([["s1", "s2"], { searchTransactionHistory: true }]);
  });

  test("getBlockHeight asks for confirmed", async () => {
    const { rpc, calls } = client(() => result(1234));
    expect(await rpc.getBlockHeight()).toBe(1234);
    expect(calls[0]!.params).toEqual([{ commitment: "confirmed" }]);
  });
});

describe("retries", () => {
  test("retries a 429 with bounded exponential backoff, then succeeds", async () => {
    const { rpc, calls, delays } = client((_, i) => (i < 3 ? tooMany() : result(5)));
    expect(await rpc.getBlockHeight()).toBe(5);
    expect(calls.length).toBe(4);
    expect(delays).toEqual([500, 1000, 2000]);
  });

  test("honours Retry-After in seconds, capped", async () => {
    const { rpc, delays } = client((_, i) => (i === 0 ? tooMany("2") : i === 1 ? tooMany("3600") : result(5)));
    expect(await rpc.getBlockHeight()).toBe(5);
    expect(delays).toEqual([2000, 30000]);
  });

  test("retries a JSON-RPC 429 sent with HTTP 200", async () => {
    const { rpc, calls } = client((_, i) => (i === 0 ? rpcError(429, "Too many requests") : result(5)));
    expect(await rpc.getBlockHeight()).toBe(5);
    expect(calls.length).toBe(2);
  });

  test("retries network errors and 503", async () => {
    const { rpc, calls } = client((_, i) =>
      i === 0 ? networkDown() : i === 1 ? { kind: "json", status: 503, body: "busy" } : result(5),
    );
    expect(await rpc.getBlockHeight()).toBe(5);
    expect(calls.length).toBe(3);
  });

  test("gives up after maxAttempts, with every delay at most 8 s", async () => {
    const { rpc, calls, delays } = client(() => tooMany(), 7);
    const error = await rpc.getBlockHeight().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RpcError);
    expect((error as RpcError).kind).toBe("http");
    expect((error as RpcError).status).toBe(429);
    expect(calls.length).toBe(7);
    expect(delays).toEqual([500, 1000, 2000, 4000, 8000, 8000]);
  });

  test("jitter shortens a delay to between half and all of it", async () => {
    const fake = scriptedFetch((_, i) => (i === 0 ? tooMany() : result(5)));
    const clock = recordingSleep();
    const rpc = createRpcClient({ url: URL, fetch: fake.fetch, sleep: clock.sleep, random: () => 0 });
    await rpc.getBlockHeight();
    expect(clock.delays).toEqual([250]);
  });

  test("never retries a program error in preflight", async () => {
    const data = { err: { InstructionError: [3, { Custom: 12 }] }, logs: [] };
    const { rpc, calls } = client(() => rpcError(-32002, "Transaction simulation failed", data));
    const error = await rpc.sendTransaction("dHg=").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RpcError);
    expect(error).toMatchObject({ kind: "rpc", code: -32002, data });
    expect(calls.length).toBe(1);
  });

  test("never retries a 403 or a malformed response", async () => {
    const forbidden = client(() => ({ kind: "json", status: 403, body: "no" }));
    await expect(forbidden.rpc.getBlockHeight()).rejects.toMatchObject({ kind: "http", status: 403 });
    expect(forbidden.calls.length).toBe(1);
    const malformed = client(() => ({ kind: "json", body: { jsonrpc: "2.0", id: 1 } }));
    await expect(malformed.rpc.getBlockHeight()).rejects.toMatchObject({ kind: "invalid-response" });
    expect(malformed.calls.length).toBe(1);
  });

  test("rejects lamports beyond 2^53 rather than rounding them", async () => {
    const { rpc } = client(() => result(2 ** 53 + 2));
    await expect(rpc.getMinimumBalanceForRentExemption(1)).rejects.toMatchObject({ kind: "invalid-response" });
  });
});
