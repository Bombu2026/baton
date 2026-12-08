import {
  addressEquals,
  addressToBase58,
  buildPayTransaction,
  decodeState,
  decodeTokenAccount,
  formatTransactionFailure,
  PROGRAM_IDS,
  readPot,
  RpcError,
  sendAndConfirm,
  signTransaction,
  transactionToBase64,
  type AccountInfo,
  type Address,
  type ClusterConfig,
  type RpcClient,
  type Signer,
  type Simulation,
} from "@baton/chain";
import { err, ok, type Result } from "@baton/engine";
import type { ClusterName } from "./cluster";
import { findPayment, type FoundPayment, type HistoryReader } from "./history";
import { payMemo } from "./memo";
import { parseWinner, type VerifierReport } from "./report";
import { failureText, sendOptions, type SendDeps } from "./submit";
import { windowPosition } from "./window";

export const SIMULATION_UNIT_LIMIT = 1_400_000;
const UNIT_MARGIN_PERCENT = 20;
export const DEFAULT_PRICE_MICROLAMPORTS = 20_000n;
export const DEFAULT_MAX_PRICE_MICROLAMPORTS = 2_000_000n;

export type PayMode = "plan" | "dry-run" | "send";
export type PayStatus =
  | "paid"
  | "already-paid"
  | "no-winner"
  | "saturated"
  | "too-early"
  | "too-late"
  | "empty-pot"
  | "ready"
  | "dry-run"
  | "not-initialized"
  | "incomplete"
  | "report-mismatch"
  | "invalid-winner"
  | "not-result-key"
  | "simulation-failed"
  | "simulation-mismatch"
  | "send-failed"
  | "expired";

// Exit 0: done, or nothing to do now. Exit 1: a refusal or a failure someone must look at.
const SETTLED: ReadonlySet<PayStatus> = new Set(["paid", "already-paid", "no-winner", "saturated", "too-early", "too-late", "empty-pot", "ready", "dry-run"]);

export type PayOutput = {
  readonly status: PayStatus;
  readonly cluster: ClusterName;
  readonly day: string;
  readonly winner: string | null;
  readonly signature: string | null;
  /** Base units (6 decimals) the winner's account receives. */
  readonly amount: string | null;
  readonly units: number | null;
  readonly detail: string | null;
};
export type PayOutcome = { readonly code: 0 | 1; readonly output: PayOutput };

export type PayRequest = {
  readonly cluster: ClusterName;
  readonly config: ClusterConfig;
  readonly day: bigint;
  readonly report: VerifierReport;
  /** Null in plan mode only. */
  readonly signer: Signer | null;
  readonly mode: PayMode;
  readonly priceMicroLamports: bigint;
  readonly maxPriceMicroLamports: bigint;
  readonly maxBuilds: number;
  /** devnet only: a report of the verifier's --links mode, without network nor source. */
  readonly allowFileReport: boolean;
};
export type PayDeps = SendDeps & { readonly history: HistoryReader; readonly now: () => bigint };

type Fields = Partial<Omit<PayOutput, "status" | "cluster" | "day">>;
type Target = { readonly signer: Signer; readonly winner: Address; readonly winnerText: string; readonly balance: bigint };
/** A transaction this run sent whose blockhash expired: it may still have landed. */
type Sent = { readonly signature: string; readonly amount: string; readonly units: number };
type Attempt = { readonly final: PayOutcome } | { readonly expired: Sent } | { readonly beaten: true };

function outcome(request: PayRequest, status: PayStatus, fields: Fields = {}): PayOutcome {
  const output: PayOutput = { status, cluster: request.cluster, day: request.day.toString(), winner: null, signature: null, amount: null, units: null, detail: null, ...fields };
  return { code: SETTLED.has(status) ? 0 : 1, output };
}

// local takes any report. devnet and mainnet take the report of their own network, read from
// Arweave; devnet also takes a --links report when the operator says so, mainnet never.
function reportMismatch(request: PayRequest): string | null {
  const { report, day, cluster } = request;
  if (BigInt(report.day) !== day) return `the verifier report is for day ${report.day}`;
  if (cluster === "local") return null;
  if (report.network !== null && report.network !== cluster) return `the verifier report is for ${report.network}`;
  if (report.network === cluster && report.origin === "arweave") return null;
  if (cluster === "mainnet") return "mainnet pays only a report the verifier read from Arweave (--arweave), with its network";
  if (request.allowFileReport) return null;
  return "devnet pays a report without network or from --links only with --allow-file-report";
}

// The winner must be a wallet: no account yet, or a System account without data. A mint or a
// program pasted as a wallet would get an ATA nobody controls, and the pot with it.
function walletProblem(info: AccountInfo | null): string | null {
  if (info === null) return null;
  if (info.executable) return "the winner's address is an executable account";
  if (info.owner !== addressToBase58(PROGRAM_IDS.systemProgram)) return `the winner's address is an account owned by ${info.owner}`;
  return info.data.length === 0 ? null : "the winner's address is a System account that holds data";
}

const isPaid = (lastPaidDay: bigint | null, day: bigint): boolean => lastPaidDay !== null && lastPaidDay >= day;

const unitLimit = (units: number): number => Math.min(SIMULATION_UNIT_LIMIT, Math.ceil((units * (100 + UNIT_MARGIN_PERCENT)) / 100));

function priceFor(request: PayRequest, attempt: number): bigint {
  const doubled = request.priceMicroLamports * 2n ** BigInt(attempt);
  return doubled < request.maxPriceMicroLamports ? doubled : request.maxPriceMicroLamports;
}

// Reads State, the window and the verifier report; pays only the day's `payable` wallet.
// Nothing is signed before every check passes. Plan mode stops at "ready" with no key.
export async function runPay(deps: PayDeps, request: PayRequest): Promise<PayOutcome> {
  const done = (status: PayStatus, fields?: Fields): PayOutcome => outcome(request, status, fields);
  const mismatch = reportMismatch(request);
  if (mismatch !== null) return done("report-mismatch", { detail: mismatch });
  const pot = await readPot(deps.rpc, request.config);
  if (!pot.initialized) return done("not-initialized");
  if (isPaid(pot.lastPaidDay, request.day)) return done("already-paid");
  const position = windowPosition(request.day, deps.now());
  if (position !== "open") return done(position);
  if (request.report.saturated) return done("saturated", { detail: "the day holds over 10,000 items: nobody is paid, the pot rolls over" });
  if (!request.report.complete) return done("incomplete", { detail: "the verifier skipped claims or a gateway did not list to the end" });
  const payable = request.report.payable;
  if (payable === null) return done("no-winner");
  const winner = parseWinner(payable.wallet);
  if (!winner.ok) return done("invalid-winner", { winner: payable.wallet, detail: winner.error });
  const { config } = request;
  if (addressEquals(winner.value, config.pot)) return done("invalid-winner", { winner: payable.wallet, detail: "pot" });
  const notWallet = walletProblem(await deps.rpc.getAccountInfo(payable.wallet));
  if (notWallet !== null) return done("invalid-winner", { winner: payable.wallet, detail: notWallet });
  if (pot.balance === 0n) return done("empty-pot", { winner: payable.wallet });
  if (request.mode === "plan") return done("ready", { winner: payable.wallet, amount: pot.balance.toString() });
  if (request.signer === null) throw new Error("runPay: a key is required outside plan mode");
  if (pot.resultKey !== addressToBase58(request.signer.address)) {
    return done("not-result-key", { winner: payable.wallet, detail: `State expects ${pot.resultKey}` });
  }
  return payLoop(deps, request, { signer: request.signer, winner: winner.value, winnerText: payable.wallet, balance: pot.balance });
}

// One build per blockhash. Before each rebuild State is read again: another run may have paid.
async function payLoop(deps: PayDeps, request: PayRequest, target: Target): Promise<PayOutcome> {
  const paidMeanwhile = async (): Promise<boolean> => isPaid((await readPot(deps.rpc, request.config)).lastPaidDay, request.day);
  const sent: Sent[] = [];
  for (let attempt = 0; attempt < request.maxBuilds; attempt++) {
    if (attempt > 0 && (await paidMeanwhile())) return paidElsewhere(deps, request, target, sent);
    const result = await attemptPay(deps, request, target, priceFor(request, attempt));
    if ("final" in result) return result.final;
    if ("beaten" in result) return paidElsewhere(deps, request, target, sent);
    sent.push(result.expired);
  }
  if (await paidMeanwhile()) return paidElsewhere(deps, request, target, sent);
  const signature = sent.at(-1)?.signature ?? null;
  return outcome(request, "expired", { winner: target.winnerText, signature, detail: `${request.maxBuilds} blockhashes expired` });
}

// The day got paid while this run was at it. The pay of the day in the history of State says by
// whom: one of this run's expired transactions that landed after all, or another run.
async function paidElsewhere(deps: PayDeps, request: PayRequest, target: Target, sent: readonly Sent[]): Promise<PayOutcome> {
  const { config, day } = request;
  const base = { winner: target.winnerText };
  let payment: FoundPayment | null;
  try {
    payment = await findPayment(deps.history, config, addressToBase58(config.state), day);
  } catch (error: unknown) {
    if (!(error instanceof RpcError)) throw error;
    return outcome(request, "already-paid", { ...base, detail: `paid by another run; the history of State is unreadable: ${error.message}` });
  }
  if (payment === null) return outcome(request, "already-paid", { ...base, detail: "paid by another run; its pay is not in the history of State" });
  const ours = sent.find((s) => s.signature === payment.signature);
  if (ours !== undefined) return outcome(request, "paid", { ...base, ...ours, detail: "landed after its blockhash expired" });
  return outcome(request, "already-paid", { ...base, signature: payment.signature, detail: "paid by another run" });
}

// Anyone can send SOL to the winner's ATA before it exists: the address then holds a System
// account with no data, which CreateIdempotent turns into the ATA. It holds no token yet.
async function tokenAmountOf(rpc: RpcClient, address: Address): Promise<bigint> {
  const info = await rpc.getAccountInfo(addressToBase58(address));
  if (info === null) return 0n;
  if (info.owner === addressToBase58(PROGRAM_IDS.systemProgram) && info.data.length === 0) return 0n;
  if (info.owner !== addressToBase58(PROGRAM_IDS.token2022Program)) throw new Error(`the winner's token account is owned by ${info.owner}`);
  const token = decodeTokenAccount(info.data);
  if (!token.ok) throw new Error(`the winner's token account is not one: ${token.error}`);
  return token.value.amount;
}

async function attemptPay(deps: PayDeps, request: PayRequest, target: Target, price: bigint): Promise<Attempt> {
  const { rpc } = deps;
  const { config, day, report } = request;
  const done = (status: PayStatus, fields: Fields = {}): Attempt => ({ final: outcome(request, status, { winner: target.winnerText, ...fields }) });
  const failed = async (status: PayStatus, detail: string): Promise<Attempt> =>
    isPaid((await readPot(rpc, config)).lastPaidDay, day) ? { beaten: true } : done(status, { detail });
  const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash();
  const memo = payMemo(day, report.listId, report.digest);
  const build = (limit: number) =>
    buildPayTransaction({ config, resultKey: target.signer.address, winner: target.winner, day, memo, recentBlockhash: blockhash, computeUnitLimit: limit, computeUnitPriceMicroLamports: price });
  const { transaction: unsigned, destination } = build(SIMULATION_UNIT_LIMIT);
  const before = await tokenAmountOf(rpc, destination);
  const draft = await signTransaction(unsigned, [target.signer]);
  const probe = await rpc.simulateTransaction(transactionToBase64(draft));
  if (probe.err !== null) return failed("simulation-failed", failureText(probe.err, draft, config.programId));
  if (probe.unitsConsumed === undefined) return done("simulation-failed", { detail: "the simulation gave no unitsConsumed" });
  const signed = await signTransaction(build(unitLimit(probe.unitsConsumed)).transaction, [target.signer]);
  const accounts = [destination, config.state, config.potTokenAccount].map(addressToBase58);
  const sim = await rpc.simulateTransaction(transactionToBase64(signed), { accounts });
  if (sim.err !== null) return failed("simulation-failed", failureText(sim.err, signed, config.programId));
  const moved = checkSimulation(sim, request, target, before);
  if (!moved.ok) return done("simulation-mismatch", { detail: moved.error });
  const paid = { amount: moved.value.toString(), units: probe.unitsConsumed };
  if (request.mode === "dry-run") return done("dry-run", paid);
  const sent = await sendAndConfirm(rpc, signed, { lastValidBlockHeight, programId: config.programId }, sendOptions(deps));
  if (sent.status === "confirmed") return done("paid", { ...paid, signature: sent.signature });
  if (sent.status === "failed") return failed("send-failed", formatTransactionFailure(sent.failure));
  return { expired: { signature: sent.signature, ...paid } };
}

function tokenOf(info: AccountInfo | null | undefined, what: string) {
  if (info === null || info === undefined) return err(`${what} is absent after the simulation`);
  if (info.owner !== addressToBase58(PROGRAM_IDS.token2022Program)) return err(`${what} is not a Token-2022 account`);
  const token = decodeTokenAccount(info.data);
  return token.ok ? ok(token.value) : err(`${what}: ${token.error}`);
}

// The checks of launch.md §3 on the simulated accounts: the winner's ATA of the mint, owned by
// the winner whose base58 is the text the verifier published; State at J; the pot emptied.
function checkSimulation(sim: Simulation, request: PayRequest, target: Target, before: bigint): Result<bigint, string> {
  const [destinationInfo, stateInfo, potInfo] = sim.accounts;
  const destination = tokenOf(destinationInfo, "the winner's account");
  if (!destination.ok) return destination;
  const { mint, owner, amount } = destination.value;
  if (!addressEquals(mint, request.config.mint)) return err("the winner's account holds another mint");
  if (!addressEquals(owner, target.winner) || addressToBase58(owner) !== target.winnerText) return err("the winner's account has another owner");
  if (stateInfo === null || stateInfo === undefined) return err("State is absent after the simulation");
  if (stateInfo.owner !== addressToBase58(request.config.programId)) return err("State is not owned by the program");
  const state = decodeState(stateInfo.data);
  if (!state.ok || state.value.lastPaidDay !== request.day) return err("State does not hold the day after the simulation");
  const pot = tokenOf(potInfo, "the pot account");
  if (!pot.ok) return pot;
  if (pot.value.amount !== 0n) return err("the pot is not emptied by the simulation");
  const moved = amount - before;
  return moved >= target.balance ? ok(moved) : err(`the winner receives ${moved}, under the ${target.balance} read`);
}
