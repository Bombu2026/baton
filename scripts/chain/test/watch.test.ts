import { describe, expect, test } from "bun:test";
import { addressToBase58, buildPayTransaction, signTransaction, type Signer } from "@baton/chain";
import { createHistoryReader } from "../lib/history";
import { runPay } from "../lib/pay";
import { parseVerifierReport, type VerifierReport } from "../lib/report";
import { runWatch, type WatchRequest } from "../lib/watch";
import { closingTime } from "../lib/window";
import { FakeChain } from "./fake-chain";
import type { ClusterName } from "../lib/cluster";
import { DAY, newSigner, recordingSleep, reportBytes, rpcOf, testKeys, touchState, WINDOW_OPEN, type ReportFields, type TestKeys } from "./helpers";

const POT = 5_000_000n;
const C_PLUS_3H = closingTime(DAY) + 3n * 3600n;
const ENOUGH = 1_000_000_000n;

type Setup = { readonly keys: TestKeys; readonly chain: FakeChain; readonly winner: Signer };

async function setup(lamports = ENOUGH): Promise<Setup> {
  const keys = await testKeys();
  const winner = await newSigner();
  const chain = new FakeChain(
    keys.config,
    { resultKey: keys.result.address, potBalance: POT, lamports: new Map([[addressToBase58(keys.result.address), lamports]]) },
    WINDOW_OPEN + 60n,
  );
  return { keys, chain, winner };
}

function reportOf(s: Setup, fields: ReportFields = {}): VerifierReport {
  const wallet = fields.wallet === undefined ? addressToBase58(s.winner.address) : fields.wallet;
  const parsed = parseVerifierReport(reportBytes({ ...fields, wallet }));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}

function watch(s: Setup, now: bigint, report: VerifierReport | null, cluster: ClusterName = "local") {
  const { sleep } = recordingSleep();
  const rpc = rpcOf(s.chain, sleep);
  const history = createHistoryReader({ url: "http://127.0.0.1:8899", fetch: s.chain.fetch, sleep });
  const request: WatchRequest = { cluster, config: s.keys.config, day: DAY, report, minLamports: 50_000_000n };
  return runWatch({ rpc, history, now: () => now }, request);
}

async function payNormally(s: Setup, report: VerifierReport): Promise<void> {
  const { sleep } = recordingSleep();
  const history = createHistoryReader({ url: "http://127.0.0.1:8899", fetch: s.chain.fetch, sleep });
  const out = await runPay(
    { rpc: rpcOf(s.chain, sleep), history, now: () => s.chain.now, sleep, pollIntervalMs: 0 },
    { cluster: "local", config: s.keys.config, day: DAY, report, signer: s.keys.result, mode: "send", priceMicroLamports: 1n, maxPriceMicroLamports: 1n, maxBuilds: 1, allowFileReport: false },
  );
  expect(out.output.status).toBe("paid");
}

const codes = (out: Awaited<ReturnType<typeof runWatch>>) => out.output.alerts.map((a) => a.code);

describe("runWatch", () => {
  test("paid as the verifier said: ok, exit 0", async () => {
    const s = await setup();
    const report = reportOf(s);
    await payNormally(s, report);
    const out = await watch(s, C_PLUS_3H + 60n, report);
    expect(codes(out)).toEqual([]);
    expect(out.code).toBe(0);
    expect(out.output).toMatchObject({ status: "ok", lastPaidDay: DAY.toString(), payment: s.chain.landed[0]!.signature });
  });

  test("a winner and J unpaid at C + 3 h: alert, exit 1", async () => {
    const s = await setup();
    const out = await watch(s, C_PLUS_3H, reportOf(s));
    expect(codes(out)).toEqual(["unpaid"]);
    expect(out.code).toBe(1);
    expect(out.output.alerts[0]!.message).toContain(addressToBase58(s.winner.address));
  });

  test("before C + 3 h, or without a winner, an unpaid day is no alert", async () => {
    const s = await setup();
    expect(codes(await watch(s, C_PLUS_3H - 1n, reportOf(s)))).toEqual([]);
    expect(codes(await watch(s, C_PLUS_3H + 1n, reportOf(s, { wallet: null })))).toEqual([]);
  });

  test("an incomplete verification past C + 3 h is an alert", async () => {
    const s = await setup();
    expect(codes(await watch(s, C_PLUS_3H, reportOf(s, { wallet: null, complete: false })))).toEqual(["incomplete"]);
  });

  test("the result key short of SOL: alert", async () => {
    const s = await setup(10_000_000n);
    const out = await watch(s, C_PLUS_3H, null);
    expect(codes(out)).toEqual(["low-balance"]);
    expect(out.output.resultKeyLamports).toBe("10000000");
  });

  test("the on-chain payment went to another wallet: alert", async () => {
    const s = await setup();
    const other = await newSigner();
    await payNormally(s, reportOf(s, { wallet: addressToBase58(other.address) }));
    expect(codes(await watch(s, C_PLUS_3H, reportOf(s)))).toEqual(["payment-mismatch"]);
  });

  test("the on-chain memo carries another digest: alert", async () => {
    const s = await setup();
    await payNormally(s, reportOf(s, { digest: "cd".repeat(32) }));
    const out = await watch(s, C_PLUS_3H, reportOf(s));
    expect(codes(out)).toEqual(["payment-mismatch"]);
    expect(out.output.alerts[0]!.message).toContain("digest");
  });

  test("a saturated day past C + 3 h is named as such, not as incomplete", async () => {
    const s = await setup();
    expect(codes(await watch(s, C_PLUS_3H, reportOf(s, { saturated: true })))).toEqual(["saturated"]);
  });

  test("a paid day the gateways no longer list to the end is incomplete, not paid without a winner", async () => {
    const s = await setup();
    await payNormally(s, reportOf(s));
    const out = await watch(s, C_PLUS_3H, reportOf(s, { wallet: null, sourceComplete: false }));
    expect(codes(out)).toEqual(["incomplete"]);
    expect(out.output.payment).not.toBeNull();
  });

  test("paid while the verifier names nobody: alert", async () => {
    const s = await setup();
    await payNormally(s, reportOf(s));
    expect(codes(await watch(s, C_PLUS_3H, reportOf(s, { wallet: null })))).toEqual(["paid-without-winner"]);
  });

  test("J paid but no pay transaction in the recent history of State: alert", async () => {
    const s = await setup();
    s.chain.ledger = { ...s.chain.ledger, lastPaidDay: DAY, potBalance: 0n };
    expect(codes(await watch(s, C_PLUS_3H, reportOf(s)))).toEqual(["payment-not-found"]);
  });

  test("a pay transaction with a hand-written memo is still compared by destination and digest", async () => {
    const s = await setup();
    const { blockhash } = await rpcOf(s.chain, recordingSleep().sleep).getLatestBlockhash();
    const built = buildPayTransaction({
      config: s.keys.config,
      resultKey: s.keys.result.address,
      winner: s.winner.address,
      day: DAY,
      memo: "free text",
      recentBlockhash: blockhash,
      computeUnitLimit: 200_000,
      computeUnitPriceMicroLamports: 0n,
    });
    expect(await s.chain.land(await signTransaction(built.transaction, [s.keys.result]))).toBeNull();
    const out = await watch(s, C_PLUS_3H, reportOf(s));
    expect(codes(out)).toEqual(["payment-mismatch"]);
  });

  test("State absent: alert not-initialized", async () => {
    const s = await setup();
    s.chain.ledger = { ...s.chain.ledger, initialized: false };
    expect(codes(await watch(s, C_PLUS_3H, null))).toEqual(["not-initialized"]);
  });

  test("a report of another day is refused", async () => {
    const s = await setup();
    expect(codes(await watch(s, C_PLUS_3H, reportOf(s, { day: Number(DAY) + 1 })))).toEqual(["report-mismatch"]);
  });

  test("a report of another network than the cluster is refused", async () => {
    const s = await setup();
    const out = await watch(s, C_PLUS_3H, reportOf(s, { network: "mainnet" }), "devnet");
    expect(codes(out)).toEqual(["report-mismatch"]);
    expect(out.output.alerts[0]!.message).toContain("mainnet");
    expect(codes(await watch(s, C_PLUS_3H, reportOf(s), "devnet"))).toEqual(["unpaid"]);
  });
});

describe("runWatch: the history of State (CHAIN-06)", () => {
  test("a pay followed by 120 transactions that touch State is still found, page after page", async () => {
    const s = await setup();
    const report = reportOf(s);
    await payNormally(s, report);
    const paid = s.chain.landed[0]!.signature;
    await touchState(s.chain, 120);
    const out = await watch(s, C_PLUS_3H + 60n, report);
    expect(codes(out)).toEqual([]);
    expect(out.output.payment).toBe(paid);
    expect(s.chain.count("getSignaturesForAddress")).toBe(2);
  });

  test("traffic on State older than the window ends the search at once", async () => {
    const s = await setup();
    s.chain.now = WINDOW_OPEN - 3_600n;
    await touchState(s.chain, 5);
    s.chain.ledger = { ...s.chain.ledger, lastPaidDay: DAY, potBalance: 0n };
    const out = await watch(s, C_PLUS_3H, reportOf(s));
    expect(codes(out)).toEqual(["payment-not-found"]);
    expect([s.chain.count("getSignaturesForAddress"), s.chain.count("getTransaction")]).toEqual([1, 0]);
  });
});
