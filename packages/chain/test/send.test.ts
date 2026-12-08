import { describe, expect, test } from "bun:test";
import { addressFromBase58 } from "../src/address";
import { createRpcClient } from "../src/rpc";
import { sendAndConfirm } from "../src/send";
import { createTransaction, deserializeTransaction, transactionId, type Transaction } from "../src/transaction";
import { recordingSleep, result, rpcError, scriptedFetch, tooMany, type Reply, type RpcCall } from "./fake-fetch";
import { hexBytes, vectors } from "./vectors";

const payCase = vectors.messages.cases.find((c) => c.cluster === "test" && c.kind === "pay")!.case;
const programId = addressFromBase58(vectors.messages.testCluster.programId);

function signedPay(): Transaction {
  const decoded = deserializeTransaction(hexBytes(payCase.transaction!));
  if (!decoded.ok) throw new Error(decoded.error);
  return decoded.value;
}

const ctx = (slot: number) => ({ context: { slot } });
const statuses = (status: unknown): Reply => result({ ...ctx(1), value: [status] });
const confirmed = { slot: 42, confirmations: 1, err: null, confirmationStatus: "confirmed" };

type Handlers = Partial<Record<string, (call: RpcCall, nth: number) => Reply>>;

function run(handlers: Handlers, lastValidBlockHeight = 110) {
  const counts = new Map<string, number>();
  const fake = scriptedFetch((call) => {
    const nth = counts.get(call.method) ?? 0;
    counts.set(call.method, nth + 1);
    const handler = handlers[call.method];
    if (handler === undefined) throw new Error(`unexpected ${call.method}`);
    return handler(call, nth);
  });
  const clock = recordingSleep();
  const rpc = createRpcClient({ url: "http://127.0.0.1:8899", fetch: fake.fetch, sleep: clock.sleep, random: () => 1 });
  const outcome = sendAndConfirm(rpc, signedPay(), { lastValidBlockHeight, programId }, { sleep: clock.sleep, pollIntervalMs: 2000 });
  const sends = () => fake.calls.filter((c) => c.method === "sendTransaction");
  return { outcome, calls: fake.calls, sends, delays: clock.delays };
}

describe("sendAndConfirm", () => {
  test("resends the same signed bytes until the status is confirmed", async () => {
    const r = run({
      getBlockHeight: (_, n) => result(100 + n),
      sendTransaction: () => result(payCase.signature!),
      getSignatureStatuses: (_, n) => statuses(n < 2 ? null : confirmed),
    });
    expect(await r.outcome).toEqual({ status: "confirmed", signature: payCase.signature!, slot: 42 });
    const sent = r.sends().map((c) => (c.params as unknown[])[0]);
    expect(sent.length).toBe(3);
    expect(new Set(sent).size).toBe(1);
    expect(r.delays).toEqual([2000, 2000]);
  });

  test("stops in expired once the block height passes lastValidBlockHeight, after a history lookup", async () => {
    const r = run(
      {
        getBlockHeight: (_, n) => result(108 + n),
        sendTransaction: () => result(payCase.signature!),
        getSignatureStatuses: () => statuses(null),
      },
      110,
    );
    expect(await r.outcome).toEqual({ status: "expired", signature: payCase.signature! });
    expect(r.sends().length).toBe(3);
    const lookups = r.calls.filter((c) => c.method === "getSignatureStatuses").map((c) => (c.params as [unknown, { searchTransactionHistory: boolean }])[1]);
    expect(lookups.at(-1)).toEqual({ searchTransactionHistory: true });
    expect(lookups.slice(0, -1).every((p) => !p.searchTransactionHistory)).toBe(true);
  });

  test("a transaction found in history after expiry is confirmed, not expired", async () => {
    const r = run(
      {
        getBlockHeight: (_, n) => result(110 + n),
        sendTransaction: () => result(payCase.signature!),
        getSignatureStatuses: (_, n) => statuses(n === 0 ? null : confirmed),
      },
      110,
    );
    expect(await r.outcome).toEqual({ status: "confirmed", signature: payCase.signature!, slot: 42 });
  });

  test("a program error in preflight fails at once, decoded, without any retry", async () => {
    const r = run({
      getBlockHeight: () => result(100),
      sendTransaction: () => rpcError(-32002, "Transaction simulation failed", { err: { InstructionError: [3, { Custom: 12 }] }, logs: [] }),
    });
    expect(await r.outcome).toEqual({
      status: "failed",
      signature: payCase.signature!,
      failure: { kind: "program", instructionIndex: 3, code: 12, name: "DayAlreadyPaid", message: "day already paid" },
    });
    expect(r.sends().length).toBe(1);
    expect(r.delays).toEqual([]);
  });

  test("a failed status on chain is reported as failed", async () => {
    const r = run({
      getBlockHeight: () => result(100),
      sendTransaction: () => result(payCase.signature!),
      getSignatureStatuses: () => statuses({ ...confirmed, err: { InstructionError: [3, { Custom: 14 }] } }),
    });
    expect(await r.outcome).toMatchObject({ status: "failed", failure: { kind: "program", name: "TooEarly" } });
  });

  test("a 429 on sendTransaction backs off and resends the same bytes", async () => {
    const r = run({
      getBlockHeight: () => result(100),
      sendTransaction: (_, n) => (n === 0 ? tooMany() : result(payCase.signature!)),
      getSignatureStatuses: () => statuses(confirmed),
    });
    expect(await r.outcome).toMatchObject({ status: "confirmed" });
    const sent = r.sends().map((c) => (c.params as unknown[])[0]);
    expect(sent.length).toBe(2);
    expect(sent[0]).toBe(sent[1]);
    expect(r.delays).toEqual([500]);
  });

  test("AlreadyProcessed and BlockhashNotFound in preflight keep the loop going", async () => {
    const r = run({
      getBlockHeight: () => result(100),
      sendTransaction: (_, n) =>
        rpcError(-32002, "Transaction simulation failed", { err: n === 0 ? "BlockhashNotFound" : "AlreadyProcessed" }),
      getSignatureStatuses: (_, n) => statuses(n === 0 ? null : confirmed),
    });
    expect(await r.outcome).toMatchObject({ status: "confirmed" });
    expect(r.sends().length).toBe(2);
  });

  test("other preflight errors fail with their text", async () => {
    const r = run({
      getBlockHeight: () => result(100),
      sendTransaction: () => rpcError(-32002, "Transaction simulation failed", { err: "InsufficientFundsForFee" }),
    });
    expect(await r.outcome).toMatchObject({ status: "failed", failure: { kind: "transaction", error: "InsufficientFundsForFee" } });
  });

  test("refuses a transaction that is not fully signed", async () => {
    const tx = createTransaction(signedPay().message);
    const rpc = createRpcClient({ url: "http://127.0.0.1:8899", fetch: scriptedFetch(() => result(1)).fetch });
    await expect(sendAndConfirm(rpc, tx, { lastValidBlockHeight: 1, programId })).rejects.toThrow("not fully signed");
    expect(transactionId(signedPay())).toBe(payCase.signature!);
  });
});
