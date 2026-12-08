import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { payMemo } from "../../chain/lib/memo";
import { parseVerifierReport } from "../../chain/lib/report";
import { bun, get, parsed, text, type Ctx } from "./proc";

// The pieces every scenario reads: a snapshot of the chain, a day laid out and settled by the
// verifier CLI, a run of scripts/chain/pay.ts, and the transactions the probe reads back.

export type Snapshot = {
  readonly today: bigint;
  readonly lastPaidDay: string;
  readonly resultKey: string;
  readonly resultLamports: number;
  readonly pot: bigint;
  readonly winner: bigint | null;
  readonly stateOk: number;
  readonly stateTotal: number;
  /** Every signature that touched State, newest first. */
  readonly stateSignatures: readonly string[];
};

export type SettledDay = {
  readonly day: bigint;
  readonly reportPath: string;
  readonly verifierCode: number;
  readonly payable: string;
  readonly expectedMemo: string;
};

export type CliRun = { readonly code: number; readonly status: string; readonly out: unknown };
export type Tx = { readonly label: string; readonly signature: string };

const big = (value: unknown): bigint | null => (typeof value === "string" && /^\d+$/.test(value) ? BigInt(value) : null);

export async function snapshot(ctx: Ctx, winner?: string): Promise<Snapshot> {
  const ran = await bun(ctx, "scripts/local/probe.ts", "snapshot", ...(winner === undefined ? [] : ["--winner", winner]));
  if (ran.code !== 0) throw new Error(`snapshot: ${ran.stderr}`);
  const s = parsed(ran.stdout);
  return {
    today: big(get(s, "clock.today")) ?? 0n,
    lastPaidDay: text(s, "state.lastPaidDay"),
    resultKey: text(s, "state.resultKey"),
    resultLamports: Number(get(s, "resultKeyLamports") ?? -1),
    pot: big(get(s, "pot.balance")) ?? 0n,
    winner: big(get(s, "winner.balance")),
    stateOk: Number(get(s, "stateSignatures.ok") ?? -1),
    stateTotal: Number(get(s, "stateSignatures.total") ?? -1),
    stateSignatures: ((list) => (Array.isArray(list) ? list.map(String) : []))(get(s, "stateSignatures.list")),
  };
}

// make-day, then the verifier CLI in file mode. The report file is kept byte for byte: its
// SHA-256 is the `list` of the memo.
export async function settleDay(ctx: Ctx, day: bigint, tag: string, wallet: string | null): Promise<SettledDay> {
  const dir = join(ctx.work, "days", tag);
  mkdirSync(dir, { recursive: true });
  const made = await bun(ctx, "scripts/local/make-day.ts", "--day", day.toString(), "--out", dir, ...(wallet === null ? ["--empty"] : ["--wallet", wallet]));
  if (made.code !== 0) throw new Error(`make-day: ${made.stderr}`);
  writeFileSync(join(dir, "make-day.json"), made.stdout);
  const verified = await bun(ctx, "packages/verifier/src/cli.ts", join(dir, "runs"), "--links", join(dir, "links"), "--day", day.toString());
  if (verified.code === 2) throw new Error(`verifier: ${verified.stderr}`);
  const reportPath = join(dir, "report.json");
  writeFileSync(reportPath, verified.stdout);
  const report = parseVerifierReport(new Uint8Array(readFileSync(reportPath)));
  if (!report.ok) throw new Error(`verifier report: ${report.error}`);
  return {
    day,
    reportPath,
    verifierCode: verified.code,
    payable: report.value.payable?.wallet ?? "",
    expectedMemo: payMemo(day, report.value.listId, report.value.digest),
  };
}

export async function payCli(ctx: Ctx, settled: SettledDay, key: string, ...extra: readonly string[]): Promise<CliRun> {
  const args = ["--cluster", "local", "--rpc", ctx.rpc, "--day", settled.day.toString(), "--result", settled.reportPath, "--key", key, ...extra];
  const ran = await bun(ctx, "scripts/chain/pay.ts", ...args);
  const out = parsed(ran.stdout);
  return { code: ran.code, status: text(out, "status"), out };
}

export async function probePay(ctx: Ctx, day: bigint, key: string, winner: string): Promise<unknown> {
  const ran = await bun(ctx, "scripts/local/probe.ts", "pay", "--day", day.toString(), "--key", key, "--winner", winner);
  if (ran.code !== 0) throw new Error(`probe pay: ${ran.stderr}`);
  return parsed(ran.stdout);
}

export async function readTransactions(ctx: Ctx, txs: readonly Tx[]): Promise<readonly unknown[]> {
  const real = txs.filter((t) => t.signature !== "");
  if (real.length === 0) return [];
  const ran = await bun(ctx, "scripts/local/probe.ts", "tx", ...real.map((t) => t.signature));
  if (ran.code !== 0) throw new Error(`probe tx: ${ran.stderr}`);
  const list = parsed(ran.stdout);
  return Array.isArray(list) ? list.map((summary, i) => ({ label: real[i]?.label, ...(summary as object) })) : [];
}
