import { describe, expect, test } from "bun:test";
import {
  addressFromBase58,
  addressToBase58,
  associatedTokenAddress,
  buildPayTransaction,
  clusterConfig,
  PROGRAM_IDS,
  signTransaction,
  transactionFromBase64,
  transactionId,
  type Signer,
} from "@baton/chain";
import type { ClusterName } from "../lib/cluster";
import { createHistoryReader } from "../lib/history";
import { payMemo } from "../lib/memo";
import { runPay, type PayMode, type PayRequest } from "../lib/pay";
import { parseVerifierReport } from "../lib/report";
import { FakeChain, type RawAccount } from "./fake-chain";
import { DAY, newSigner, recordingSleep, reportBytes, rpcOf, testKeys, WINDOW_OPEN, type ReportFields, type TestKeys } from "./helpers";

const POT = 1_000_000_000n;

type Setup = { readonly keys: TestKeys; readonly chain: FakeChain; readonly winner: Signer };

async function setup(ledger: { lastPaidDay?: bigint; potBalance?: bigint } = {}): Promise<Setup> {
  const keys = await testKeys();
  const winner = await newSigner();
  const chain = new FakeChain(keys.config, { resultKey: keys.result.address, potBalance: POT, ...ledger }, WINDOW_OPEN + 180n);
  return { keys, chain, winner };
}

type RequestFields = ReportFields & { mode?: PayMode; signer?: Signer | null; cluster?: ClusterName; allowFileReport?: boolean };

function request(s: Setup, fields: RequestFields = {}): PayRequest {
  const wallet = fields.wallet === undefined ? addressToBase58(s.winner.address) : fields.wallet;
  const parsed = parseVerifierReport(reportBytes({ ...fields, wallet }));
  if (!parsed.ok) throw new Error(parsed.error);
  return {
    cluster: fields.cluster ?? "local",
    config: s.keys.config,
    day: DAY,
    report: parsed.value,
    signer: fields.signer === undefined ? s.keys.result : fields.signer,
    mode: fields.mode ?? "send",
    priceMicroLamports: 20_000n,
    maxPriceMicroLamports: 2_000_000n,
    maxBuilds: 3,
    allowFileReport: fields.allowFileReport ?? false,
  };
}

function deps(s: Setup, now = WINDOW_OPEN + 180n) {
  const log = recordingSleep();
  const history = createHistoryReader({ url: "http://127.0.0.1:8899", fetch: s.chain.fetch, sleep: log.sleep });
  return { deps: { rpc: rpcOf(s.chain, log.sleep), history, now: () => now, sleep: log.sleep, pollIntervalMs: 0 }, delays: log.delays };
}

const winnerAta = (s: Setup) => associatedTokenAddress(s.winner.address, s.keys.config.mint).address;

describe("runPay: nothing to send", () => {
  test("already paid: exit 0, no simulation, no transaction", async () => {
    const s = await setup({ lastPaidDay: DAY });
    const out = await runPay(deps(s).deps, request(s));
    expect(out.code).toBe(0);
    expect(out.output.status).toBe("already-paid");
    expect(s.chain.count("simulateTransaction") + s.chain.count("sendTransaction")).toBe(0);
  });

  test("outside the window: too-early and too-late, exit 0", async () => {
    const s = await setup();
    const early = await runPay(deps(s, WINDOW_OPEN - 1n).deps, request(s));
    const late = await runPay(deps(s, WINDOW_OPEN + 86_400n).deps, request(s));
    expect([early.code, early.output.status]).toEqual([0, "too-early"]);
    expect([late.code, late.output.status]).toEqual([0, "too-late"]);
    expect(s.chain.count("simulateTransaction")).toBe(0);
  });

  test("no winner: exit 0 with no-winner and no transaction, the pot rolls over", async () => {
    const s = await setup();
    const out = await runPay(deps(s).deps, request(s, { wallet: null }));
    expect([out.code, out.output.status]).toEqual([0, "no-winner"]);
    expect(s.chain.count("getLatestBlockhash")).toBe(0);
    expect(s.chain.ledger.potBalance).toBe(POT);
  });

  test("a saturated day is a verdict: exit 0 with saturated and no transaction, the pot rolls over", async () => {
    const s = await setup();
    const out = await runPay(deps(s).deps, request(s, { saturated: true }));
    expect([out.code, out.output.status]).toEqual([0, "saturated"]);
    expect(s.chain.count("getLatestBlockhash")).toBe(0);
    expect(s.chain.ledger.potBalance).toBe(POT);
  });

  test("a report blocked for another reason, or saturated with a payable run, is refused", () => {
    const tamper = (change: Readonly<Record<string, unknown>>): string => {
      const parsed = parseVerifierReport(new TextEncoder().encode(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(reportBytes({ wallet: "Wallet1" }))), ...change })));
      return parsed.ok ? "ok" : parsed.error;
    };
    expect(tamper({ blocked: "spam" })).toBe("blocked must be null or saturated");
    expect(tamper({ blocked: "saturated" })).toBe("a saturated report names no payable run");
  });

  test("invalid winner: bad base58 or off-curve, exit 1 before any transaction", async () => {
    const s = await setup();
    const bad = await runPay(deps(s).deps, request(s, { wallet: "0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl" }));
    const offCurve = await runPay(deps(s).deps, request(s, { wallet: addressToBase58(clusterConfig("devnet").pot) }));
    expect([bad.code, bad.output.status, bad.output.detail]).toEqual([1, "invalid-winner", "invalid-base58"]);
    expect([offCurve.code, offCurve.output.status, offCurve.output.detail]).toEqual([1, "invalid-winner", "off-curve"]);
    expect(s.chain.count("getLatestBlockhash")).toBe(0);
  });

  test("an incomplete verification or a report of another day is refused, exit 1", async () => {
    const s = await setup();
    const incomplete = await runPay(deps(s).deps, request(s, { complete: false }));
    const otherDay = await runPay(deps(s).deps, request(s, { day: Number(DAY) - 1 }));
    expect([incomplete.code, incomplete.output.status]).toEqual([1, "incomplete"]);
    expect([otherDay.code, otherDay.output.status]).toEqual([1, "report-mismatch"]);
  });

  test("empty pot: exit 0, the day stays payable", async () => {
    const s = await setup({ potBalance: 0n });
    const out = await runPay(deps(s).deps, request(s));
    expect([out.code, out.output.status]).toEqual([0, "empty-pot"]);
  });

  test("a key that is not the State result key is refused before signing", async () => {
    const s = await setup();
    const out = await runPay(deps(s).deps, request(s, { signer: await newSigner() }));
    expect([out.code, out.output.status]).toEqual([1, "not-result-key"]);
    expect(s.chain.count("simulateTransaction")).toBe(0);
  });

  test("plan mode needs no key and says ready", async () => {
    const s = await setup();
    const out = await runPay(deps(s).deps, request(s, { mode: "plan", signer: null }));
    expect(out.code).toBe(0);
    expect(out.output).toMatchObject({ status: "ready", winner: addressToBase58(s.winner.address), amount: POT.toString() });
    expect(s.chain.count("simulateTransaction")).toBe(0);
  });
});

describe("runPay: simulate then send", () => {
  test("pays the whole pot to the winner's ATA, with the memo and a 20 % unit margin", async () => {
    const s = await setup();
    const req = request(s);
    const out = await runPay(deps(s).deps, req);
    expect(out.code).toBe(0);
    expect(out.output).toMatchObject({ status: "paid", winner: addressToBase58(s.winner.address), amount: POT.toString() });
    expect(s.chain.ledger.lastPaidDay).toBe(DAY);
    expect(s.chain.ledger.potBalance).toBe(0n);
    expect(s.chain.tokenBalance(winnerAta(s))).toBe(POT);
    expect(s.chain.landed).toHaveLength(1);
    expect(out.output.signature).toBe(s.chain.landed[0]!.signature);
    const sent = s.chain.landed[0]!;
    const tx = transactionFromBase64(Buffer.from(sent.bytes).toString("base64"));
    if (!tx.ok) throw new Error(tx.error);
    const limitIx = tx.value.message.instructions[0]!;
    const limit = new DataView(limitIx.data.buffer, limitIx.data.byteOffset).getUint32(1, true);
    expect(limit).toBe(Math.ceil((out.output.units ?? 0) * 1.2));
    const payIx = tx.value.message.instructions[3]!;
    const memo = new TextDecoder().decode(payIx.data.slice(9));
    expect(memo).toBe(`baton/pay/v1 day=20794 list=${req.report.listId} digest=${req.report.digest}`);
    expect(s.chain.count("simulateTransaction")).toBe(2);
  });

  test("a winner whose ATA already holds tokens receives the pot on top, and the amount is the pot", async () => {
    const s = await setup();
    const ata = addressToBase58(winnerAta(s));
    s.chain.ledger = { ...s.chain.ledger, tokens: new Map([[ata, { owner: s.winner.address, amount: 7n }]]) };
    const out = await runPay(deps(s).deps, request(s));
    expect(out.output).toMatchObject({ status: "paid", amount: POT.toString() });
    expect(s.chain.tokenBalance(winnerAta(s))).toBe(POT + 7n);
  });

  test("a winner's ATA pre-funded in SOL by a third party is created and paid, not a crash", async () => {
    const s = await setup();
    const ata = addressToBase58(winnerAta(s));
    s.chain.ledger = { ...s.chain.ledger, lamports: new Map([[ata, 890_880n]]) };
    const out = await runPay(deps(s).deps, request(s));
    expect([out.code, out.output.status, out.output.amount]).toEqual([0, "paid", POT.toString()]);
    expect(s.chain.tokenBalance(winnerAta(s))).toBe(POT);
    expect(s.chain.ledger.lastPaidDay).toBe(DAY);
  });

  test("dry run simulates and sends nothing", async () => {
    const s = await setup();
    const out = await runPay(deps(s).deps, request(s, { mode: "dry-run" }));
    expect(out.output).toMatchObject({ status: "dry-run", amount: POT.toString() });
    expect(out.code).toBe(0);
    expect(s.chain.count("sendTransaction")).toBe(0);
    expect(s.chain.ledger.lastPaidDay).toBe(0n);
  });

  test("a failed simulation stops everything with the decoded program error", async () => {
    const s = await setup();
    s.chain.now = WINDOW_OPEN - 30n;
    const out = await runPay(deps(s).deps, request(s));
    expect([out.code, out.output.status]).toEqual([1, "simulation-failed"]);
    expect(out.output.detail).toContain("baton_pot error 14 TooEarly");
    expect(s.chain.count("sendTransaction")).toBe(0);
  });

  test("429 with Retry-After: waits as told, then pays", async () => {
    const s = await setup();
    s.chain.faults.push({ method: "getAccountInfo", status: 429, retryAfter: "1" }, { method: "sendTransaction", status: 429 });
    const { deps: d, delays } = deps(s);
    const out = await runPay(d, request(s));
    expect(out.output.status).toBe("paid");
    expect(delays).toContain(1000);
    expect(s.chain.landed).toHaveLength(1);
  });

  test("an expired blockhash is rebuilt with a doubled price and pays", async () => {
    const s = await setup();
    s.chain.heightStep = 40;
    s.chain.dropTransactions = 1;
    const out = await runPay(deps(s).deps, request(s));
    expect(out.output.status).toBe("paid");
    expect(s.chain.landed).toHaveLength(1);
    const tx = transactionFromBase64(Buffer.from(s.chain.landed[0]!.bytes).toString("base64"));
    if (!tx.ok) throw new Error(tx.error);
    const priceIx = tx.value.message.instructions[1]!;
    expect(new DataView(priceIx.data.buffer, priceIx.data.byteOffset).getBigUint64(1, true)).toBe(40_000n);
  });

  test("blockhash expired, then paid by another run: State is read again, no second payment", async () => {
    const s = await setup();
    s.chain.heightStep = 40;
    s.chain.dropTransactions = 1;
    const other = await newSigner();
    s.chain.onHeight = (height) => {
      if (height <= 1_150 || s.chain.ledger.lastPaidDay === DAY) return;
      const ata = addressToBase58(associatedTokenAddress(other.address, s.keys.config.mint).address);
      const tokens = new Map([...s.chain.ledger.tokens, [ata, { owner: other.address, amount: s.chain.ledger.potBalance }]]);
      s.chain.ledger = { ...s.chain.ledger, tokens, potBalance: 0n, lastPaidDay: DAY };
    };
    const out = await runPay(deps(s).deps, request(s));
    expect([out.code, out.output.status]).toEqual([0, "already-paid"]);
    expect(s.chain.landed).toHaveLength(0);
    expect(s.chain.tokenBalance(winnerAta(s))).toBeUndefined();
    expect([s.chain.count("getLatestBlockhash"), s.chain.count("simulateTransaction")]).toEqual([1, 2]);
  });

  test("two concurrent runs: one payment, both exit 0, the loser names the real payment", async () => {
    const s = await setup();
    const [a, b] = await Promise.all([runPay(deps(s).deps, request(s)), runPay(deps(s).deps, request(s))]);
    expect([a.code, b.code]).toEqual([0, 0]);
    expect([a.output.status, b.output.status].sort()).toEqual(["already-paid", "paid"]);
    expect(s.chain.landed).toHaveLength(1);
    expect(s.chain.tokenBalance(winnerAta(s))).toBe(POT);
    expect([a.output.signature, b.output.signature]).toEqual([s.chain.landed[0]!.signature, s.chain.landed[0]!.signature]);
  });

  test("blockhash expired while another run paid: already-paid names that run's signature", async () => {
    const s = await setup();
    s.chain.heightStep = 40;
    s.chain.dropTransactions = 1;
    const req = request(s);
    let other: string | null = null;
    s.chain.onHeight = async (height) => {
      if (height <= 1_150 || other !== null) return;
      other = "landing";
      const { blockhash } = await rpcOf(s.chain, recordingSleep().sleep).getLatestBlockhash();
      const memo = payMemo(DAY, req.report.listId, req.report.digest);
      const args = { config: s.keys.config, resultKey: s.keys.result.address, winner: s.winner.address, day: DAY, memo, recentBlockhash: blockhash };
      const tx = await signTransaction(buildPayTransaction({ ...args, computeUnitLimit: 200_000, computeUnitPriceMicroLamports: 7n }).transaction, [s.keys.result]);
      expect(await s.chain.land(tx)).toBeNull();
      other = transactionId(tx);
    };
    const out = await runPay(deps(s).deps, req);
    expect(out.code).toBe(0);
    expect(out.output).toMatchObject({ status: "already-paid", signature: other, detail: "paid by another run" });
    expect(s.chain.landed.map((l) => l.signature)).toEqual([other!]);
  });

  test("our pay landed but the node showed no status before expiry: paid, with our signature", async () => {
    const s = await setup();
    s.chain.heightStep = 40;
    s.chain.hideStatuses = true;
    const out = await runPay(deps(s).deps, request(s));
    expect(out.code).toBe(0);
    expect(out.output).toMatchObject({ status: "paid", signature: s.chain.landed[0]!.signature, amount: POT.toString() });
    expect(s.chain.landed).toHaveLength(1);
    expect(s.chain.count("getLatestBlockhash")).toBe(1);
  });

  test("three expirations in a row end in expired, exit 1", async () => {
    const s = await setup();
    s.chain.heightStep = 50;
    s.chain.dropTransactions = 3;
    const out = await runPay(deps(s).deps, request(s));
    expect([out.code, out.output.status]).toEqual([1, "expired"]);
    expect(s.chain.ledger.lastPaidDay).toBe(0n);
  });
});

describe("runPay: the winner must be a wallet (CHAIN-02)", () => {
  const LOADER = addressFromBase58("BPFLoaderUpgradeab1e11111111111111111111111");
  const accounts: readonly (readonly [string, RawAccount, string])[] = [
    ["a mint", { owner: PROGRAM_IDS.token2022Program, executable: false, data: new Uint8Array(82), lamports: 1_461_600n }, "owned by"],
    ["a program", { owner: LOADER, executable: true, data: new Uint8Array(36), lamports: 1_141_440n }, "executable"],
    ["a System account with data", { owner: PROGRAM_IDS.systemProgram, executable: false, data: new Uint8Array(80), lamports: 1_447_680n }, "data"],
  ];

  for (const [what, account, detail] of accounts) {
    test(`${what} at the winner's address is refused before any signature, in plan mode too`, async () => {
      const s = await setup();
      s.chain.accounts.set(addressToBase58(s.winner.address), account);
      const sent = await runPay(deps(s).deps, request(s));
      const plan = await runPay(deps(s).deps, request(s, { mode: "plan", signer: null }));
      for (const out of [sent, plan]) {
        expect([out.code, out.output.status]).toEqual([1, "invalid-winner"]);
        expect(out.output.detail).toContain(detail);
      }
      expect(s.chain.count("getLatestBlockhash") + s.chain.count("simulateTransaction")).toBe(0);
      expect(s.chain.ledger.potBalance).toBe(POT);
    });
  }

  test("the cluster's own mint pasted as a wallet is refused", async () => {
    const s = await setup();
    const mint = addressToBase58(s.keys.config.mint);
    s.chain.accounts.set(mint, accounts[0]![1]);
    const out = await runPay(deps(s).deps, request(s, { wallet: mint }));
    expect([out.code, out.output.status, out.output.winner]).toEqual([1, "invalid-winner", mint]);
  });

  test("a wallet holding SOL is paid like an absent account", async () => {
    const s = await setup();
    s.chain.ledger = { ...s.chain.ledger, lamports: new Map([[addressToBase58(s.winner.address), 5_000_000n]]) };
    const out = await runPay(deps(s).deps, request(s));
    expect([out.code, out.output.status]).toEqual([0, "paid"]);
  });
});

describe("runPay: the report's network and origin (CHAIN-05, V8)", () => {
  const plan = { mode: "plan", signer: null } as const;

  test("devnet and mainnet take an Arweave report of their own network only", async () => {
    const s = await setup();
    const devnet = await runPay(deps(s).deps, request(s, { ...plan, cluster: "devnet" }));
    const otherNetwork = await runPay(deps(s).deps, request(s, { ...plan, cluster: "devnet", network: "mainnet" }));
    const onMainnet = await runPay(deps(s).deps, request(s, { ...plan, cluster: "mainnet" }));
    expect([devnet.code, devnet.output.status]).toEqual([0, "ready"]);
    expect([otherNetwork.code, otherNetwork.output.status, otherNetwork.output.detail]).toEqual([1, "report-mismatch", "the verifier report is for mainnet"]);
    expect([onMainnet.code, onMainnet.output.status, onMainnet.output.detail]).toEqual([1, "report-mismatch", "the verifier report is for devnet"]);
  });

  test("a --links report, without network: refused on mainnet always, on devnet without --allow-file-report", async () => {
    const s = await setup();
    const files = { ...plan, files: true } as const;
    const mainnet = await runPay(deps(s).deps, request(s, { ...files, cluster: "mainnet", allowFileReport: true }));
    const devnet = await runPay(deps(s).deps, request(s, { ...files, cluster: "devnet" }));
    const allowed = await runPay(deps(s).deps, request(s, { ...files, cluster: "devnet", allowFileReport: true }));
    const local = await runPay(deps(s).deps, request(s, { ...files, cluster: "local" }));
    expect([mainnet.code, mainnet.output.status]).toEqual([1, "report-mismatch"]);
    expect(mainnet.output.detail).toContain("Arweave");
    expect([devnet.code, devnet.output.status]).toEqual([1, "report-mismatch"]);
    expect(devnet.output.detail).toContain("--allow-file-report");
    expect([allowed.code, allowed.output.status]).toEqual([0, "ready"]);
    expect([local.code, local.output.status]).toEqual([0, "ready"]);
  });

  test("--allow-file-report never lets another network through", async () => {
    const s = await setup();
    const out = await runPay(deps(s).deps, request(s, { ...plan, cluster: "devnet", network: "mainnet", allowFileReport: true }));
    expect([out.code, out.output.status]).toEqual([1, "report-mismatch"]);
  });
});
