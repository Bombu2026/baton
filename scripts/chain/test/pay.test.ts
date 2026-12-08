import { describe, expect, test } from "bun:test";
import { addressToBase58, associatedTokenAddress, clusterConfig, transactionFromBase64, type Signer } from "@baton/chain";
import { runPay, type PayMode, type PayRequest } from "../lib/pay";
import { parseVerifierReport } from "../lib/report";
import { FakeChain } from "./fake-chain";
import { DAY, newSigner, recordingSleep, reportBytes, rpcOf, testKeys, WINDOW_OPEN, type ReportFields, type TestKeys } from "./helpers";

const POT = 1_000_000_000n;

type Setup = { readonly keys: TestKeys; readonly chain: FakeChain; readonly winner: Signer };

async function setup(ledger: { lastPaidDay?: bigint; potBalance?: bigint } = {}): Promise<Setup> {
  const keys = await testKeys();
  const winner = await newSigner();
  const chain = new FakeChain(keys.config, { resultKey: keys.result.address, potBalance: POT, ...ledger }, WINDOW_OPEN + 180n);
  return { keys, chain, winner };
}

function request(s: Setup, fields: ReportFields & { mode?: PayMode; signer?: Signer | null } = {}): PayRequest {
  const wallet = fields.wallet === undefined ? addressToBase58(s.winner.address) : fields.wallet;
  const parsed = parseVerifierReport(reportBytes({ ...fields, wallet }));
  if (!parsed.ok) throw new Error(parsed.error);
  return {
    cluster: "local",
    config: s.keys.config,
    day: DAY,
    report: parsed.value,
    signer: fields.signer === undefined ? s.keys.result : fields.signer,
    mode: fields.mode ?? "send",
    priceMicroLamports: 20_000n,
    maxPriceMicroLamports: 2_000_000n,
    maxBuilds: 3,
  };
}

function deps(s: Setup, now = WINDOW_OPEN + 180n) {
  const log = recordingSleep();
  return { deps: { rpc: rpcOf(s.chain, log.sleep), now: () => now, sleep: log.sleep, pollIntervalMs: 0 }, delays: log.delays };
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

  test("two concurrent runs: one payment, both exit 0", async () => {
    const s = await setup();
    const [a, b] = await Promise.all([runPay(deps(s).deps, request(s)), runPay(deps(s).deps, request(s))]);
    expect([a.code, b.code]).toEqual([0, 0]);
    expect([a.output.status, b.output.status].sort()).toEqual(["already-paid", "paid"]);
    expect(s.chain.landed).toHaveLength(1);
    expect(s.chain.tokenBalance(winnerAta(s))).toBe(POT);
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
