import { addressEquals, addressToBase58, associatedTokenAddress, readPot, type ClusterConfig, type RpcClient } from "@baton/chain";
import type { ClusterName } from "./cluster";
import { findPayment, MAX_HISTORY_SIGNATURES, type HistoryReader } from "./history";
import { parsePayMemo } from "./memo";
import { parseWinner, type VerifierReport } from "./report";
import { closingTime } from "./window";

// C + 3 h: one hour after the payout window opens, the day should be paid.
export const WATCH_DELAY_SECONDS = 3n * 3600n;
// 0.05 SOL: a month of fees and winner ATAs at the rent of 2026-12 (launch.md §2).
export const DEFAULT_MIN_LAMPORTS = 50_000_000n;

export type AlertCode =
  | "not-initialized"
  | "low-balance"
  | "report-mismatch"
  | "unpaid"
  | "incomplete"
  | "saturated"
  | "payment-not-found"
  | "payment-mismatch"
  | "paid-without-winner";
export type Alert = { readonly code: AlertCode; readonly message: string };

export type WatchRequest = {
  readonly cluster: ClusterName;
  readonly config: ClusterConfig;
  readonly day: bigint;
  /** The verifier output for `day`, or null to check State and the key balance only. */
  readonly report: VerifierReport | null;
  readonly minLamports: bigint;
};
export type WatchDeps = { readonly rpc: RpcClient; readonly history: HistoryReader; readonly now: () => bigint };
export type WatchOutput = {
  readonly status: "ok" | "alert";
  readonly cluster: ClusterName;
  readonly day: string;
  readonly lastPaidDay: string | null;
  readonly resultKey: string | null;
  readonly resultKeyLamports: string | null;
  readonly potBalance: string;
  readonly payment: string | null;
  readonly alerts: readonly Alert[];
};
export type WatchOutcome = { readonly code: 0 | 1; readonly output: WatchOutput };

const alert = (code: AlertCode, message: string): Alert => ({ code, message });

const notFoundAlert = (day: bigint): Alert =>
  alert("payment-not-found", `day ${day} is paid but no pay of it is in the history of State since its window opened (${MAX_HISTORY_SIGNATURES} transactions at most)`);
const incompleteAlert = (day: bigint): Alert => alert("incomplete", `the verifier could not settle day ${day}: claims skipped or a gateway cut short`);

type DayCheck = { readonly alerts: readonly Alert[]; readonly payment: string | null };

async function checkPayment(deps: WatchDeps, request: WatchRequest, report: VerifierReport): Promise<DayCheck> {
  const { config, day } = request;
  const payment = await findPayment(deps.history, config, addressToBase58(config.state), day);
  if (payment === null) return { alerts: [notFoundAlert(day)], payment: null };
  const found = (alerts: readonly Alert[]): DayCheck => ({ alerts, payment: payment.signature });
  if (report.payable === null) return found([alert("paid-without-winner", `day ${day} was paid by ${payment.signature} while the verifier names no payable run`)]);
  const winner = parseWinner(report.payable.wallet);
  const expected = winner.ok ? associatedTokenAddress(winner.value, config.mint).address : null;
  const memo = parsePayMemo(payment.memo);
  return found([
    ...(expected !== null && addressEquals(expected, payment.destination)
      ? []
      : [alert("payment-mismatch", `${payment.signature} paid ${addressToBase58(payment.destination)}, not the ATA of ${report.payable.wallet}`)]),
    ...(memo !== null && memo.digest === report.digest && memo.day === day
      ? []
      : [alert("payment-mismatch", `${payment.signature} carries another memo than day ${day} and digest ${report.digest}`)]),
  ]);
}

// A paid day the verifier could not read to the end this time: its payment is found, never compared
// with a ranking that may lack the payable run (W1).
async function paidUnread(deps: WatchDeps, request: WatchRequest): Promise<DayCheck> {
  const { config, day } = request;
  const payment = await findPayment(deps.history, config, addressToBase58(config.state), day);
  return payment === null ? { alerts: [notFoundAlert(day), incompleteAlert(day)], payment: null } : { alerts: [incompleteAlert(day)], payment: payment.signature };
}

async function checkDay(deps: WatchDeps, request: WatchRequest, lastPaidDay: bigint): Promise<DayCheck> {
  const { report, day } = request;
  if (report === null) return { alerts: [], payment: null };
  if (BigInt(report.day) !== day) return { alerts: [alert("report-mismatch", `the verifier report is for day ${report.day}, not ${day}`)], payment: null };
  if (request.cluster !== "local" && report.network !== null && report.network !== request.cluster) {
    return { alerts: [alert("report-mismatch", `the verifier report is for ${report.network}, not ${request.cluster}`)], payment: null };
  }
  if (lastPaidDay === day) return report.complete || report.saturated ? checkPayment(deps, request, report) : paidUnread(deps, request);
  if (lastPaidDay > day || deps.now() < closingTime(day) + WATCH_DELAY_SECONDS) return { alerts: [], payment: null };
  return {
    alerts: [
      ...(report.payable === null ? [] : [alert("unpaid", `day ${day} is not paid at C + 3 h while the verifier names ${report.payable.wallet}`)]),
      ...(report.saturated ? [alert("saturated", `day ${day} holds over 10,000 items: nobody is paid, the pot rolls over`)] : []),
      ...(report.complete || report.saturated ? [] : [incompleteAlert(day)]),
    ],
    payment: null,
  };
}

// Reads only. Alerts when the day is unpaid at C + 3 h while a winner existed, when the result
// key runs short of SOL, and when the on-chain payment differs from the verifier output.
export async function runWatch(deps: WatchDeps, request: WatchRequest): Promise<WatchOutcome> {
  const pot = await readPot(deps.rpc, request.config);
  const base = { cluster: request.cluster, day: request.day.toString(), potBalance: pot.balance.toString() };
  if (!pot.initialized || pot.lastPaidDay === null || pot.resultKey === null) {
    const alerts = [alert("not-initialized", "State does not exist: run init")];
    return { code: 1, output: { status: "alert", ...base, lastPaidDay: null, resultKey: null, resultKeyLamports: null, payment: null, alerts } };
  }
  const lamports = (await deps.rpc.getAccountInfo(pot.resultKey))?.lamports ?? 0n;
  const day = await checkDay(deps, request, pot.lastPaidDay);
  const alerts = [
    ...(lamports < request.minLamports ? [alert("low-balance", `the result key holds ${lamports} lamports, under ${request.minLamports}`)] : []),
    ...day.alerts,
  ];
  const output: WatchOutput = {
    status: alerts.length === 0 ? "ok" : "alert",
    ...base,
    lastPaidDay: pot.lastPaidDay.toString(),
    resultKey: pot.resultKey,
    resultKeyLamports: lamports.toString(),
    payment: day.payment,
    alerts,
  };
  return { code: alerts.length === 0 ? 0 : 1, output };
}
