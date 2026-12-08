import { describe, expect, test } from "bun:test";
import { clockUnixTimestamp, localRpcUrl, summarizeTransaction } from "../lib/tx";

const PROGRAM = "BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo";
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const BUDGET = "ComputeBudget111111111111111111111111111111";
const ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

const paid = {
  slot: 812,
  meta: {
    err: null,
    computeUnitsConsumed: 31_250,
    logMessages: [
      `Program ${PROGRAM} invoke [1]`,
      `Program ${MEMO} invoke [2]`,
      "Program log: Memo (len 143): \"baton/pay/v1 day=20794\"",
      `Program ${MEMO} consumed 20000 of 180000 compute units`,
      `Program ${PROGRAM} consumed 27000 of 200000 compute units`,
      `Program ${PROGRAM} success`,
    ],
    innerInstructions: [{ index: 3, instructions: [{ programId: MEMO, program: "spl-memo", parsed: "baton/pay/v1 day=20794" }, { programId: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", parsed: { type: "transferChecked" } }] }],
  },
  transaction: { message: { instructions: [{ programId: BUDGET }, { programId: BUDGET }, { programId: ATA }, { programId: PROGRAM, data: "x" }] } },
};

const refused = (code: number, index = 1) => ({
  slot: 40,
  meta: { err: { InstructionError: [index, { Custom: code }] }, computeUnitsConsumed: 1_900, logMessages: [], innerInstructions: [] },
  transaction: { message: { instructions: [{ programId: BUDGET }, { programId: PROGRAM }] } },
});

describe("summarizeTransaction", () => {
  test("a paid day: units, consumed lines and the memo written by the CPI", () => {
    const summary = summarizeTransaction("sig1", paid, PROGRAM);
    expect(summary.ok).toBe(true);
    if (!summary.ok) return;
    expect(summary.value).toEqual({
      signature: "sig1",
      slot: 812,
      ok: true,
      failure: null,
      computeUnits: 31_250,
      consumed: [`${MEMO} 20000`, `${PROGRAM} 27000`],
      memos: ["baton/pay/v1 day=20794"],
      memoLogs: ["Program log: Memo (len 143): \"baton/pay/v1 day=20794\""],
    });
  });

  test("a refusal of baton_pot is decoded by its abi.json name", () => {
    const summary = summarizeTransaction("sig2", refused(15), PROGRAM);
    expect(summary.ok && summary.value.failure).toBe("TooLate (15) at instruction 1");
    expect(summary.ok && summary.value.ok).toBe(false);
  });

  test("a custom error of another program is not named after baton_pot", () => {
    const summary = summarizeTransaction("sig3", refused(2, 0), PROGRAM);
    expect(summary.ok && summary.value.failure).toBe(`${BUDGET} Custom(2) at instruction 0`);
  });

  test("a missing transaction is an error", () => {
    expect(summarizeTransaction("sig4", null, PROGRAM).ok).toBe(false);
  });
});

describe("clockUnixTimestamp", () => {
  test("reads the i64 at offset 32 of the Clock sysvar", () => {
    const data = new Uint8Array(40);
    new DataView(data.buffer).setBigInt64(32, 1_796_725_871n, true);
    expect(clockUnixTimestamp(data)).toBe(1_796_725_871n);
  });

  test("refuses a short account", () => {
    expect(() => clockUnixTimestamp(new Uint8Array(39))).toThrow(RangeError);
  });
});

describe("localRpcUrl", () => {
  test("keeps a local URL", () => {
    expect(localRpcUrl("http://127.0.0.1:8899")).toEqual({ ok: true, value: "http://127.0.0.1:8899" });
    expect(localRpcUrl(undefined)).toEqual({ ok: true, value: "http://127.0.0.1:8899" });
  });

  test("refuses devnet, mainnet and any other host", () => {
    for (const url of ["https://api.devnet.solana.com", "https://api.mainnet-beta.solana.com", "http://10.0.0.2:8899", "not a url"]) {
      expect(localRpcUrl(url).ok).toBe(false);
    }
  });
});
