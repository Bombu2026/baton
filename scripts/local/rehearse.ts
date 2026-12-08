// Rehearses the system end to end on a local validator (127.0.0.1), on five fresh ledgers:
//   1. setup, then a (window passed), b (no run), c (paid, late donation included), d (paid again);
//   2. and 3. reset and setup, then e then e2 (two concurrent pays, same bytes then distinct);
//   4. reset and setup, then f (rotation), g (watch), h (deploy then freeze a throwaway program);
//   5. reset and setup, then j (a mint and a program as the winner, refused), then i (the
//      winner's ATA pre-funded in SOL before the pay).
// Evidence goes to $BATON_LOCAL_DIR/evidence; one line per scenario on stdout. The validator is
// always stopped at the end and the throwaway keys of the work dir are deleted.
//   BATON_LOCAL_DIR=DIR bun scripts/local/rehearse.ts
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toJson } from "../chain/lib/cli";
import { readTransactions, type Tx } from "./lib/day";
import { context, exec, memoryWallet, parsed, text, type Ctx } from "./lib/proc";
import {
  alreadyPaid,
  concurrentPays,
  deployAndFreeze,
  lateDonationPaid,
  noWinner,
  notAWallet,
  prefundedAta,
  rotation,
  tooLate,
  watchFinal,
  type Outcome,
} from "./lib/scenarios";

type PhaseEvidence = { readonly phase: number; readonly winner: string; readonly setup: string; readonly transactions: readonly unknown[]; readonly logErrors: readonly string[] };

const SCENARIOS = 11;
const say = (line: string): void => void process.stdout.write(`${line}\n`);
const validator = (ctx: Ctx, step: "start" | "stop") => exec(ctx, ["bash", join(ctx.root, "scripts/local/validator.sh"), step]);

async function startPhase(ctx: Ctx, phase: number, winner: string): Promise<string> {
  await validator(ctx, "stop");
  const started = await validator(ctx, "start");
  if (started.code !== 0) throw new Error(`phase ${phase}: validator: ${started.stderr}`);
  const setup = await exec(ctx, ["bash", join(ctx.root, "scripts/local/setup.sh"), winner]);
  if (setup.code !== 0) throw new Error(`phase ${phase}: setup: ${setup.stderr}`);
  say(`phase ${phase}: ${started.stdout.trim().split("\n").at(-1)}`);
  return started.stdout + setup.stdout;
}

// The distinct ERROR lines of the validator log, without their timestamps.
function logErrors(ctx: Ctx): readonly string[] {
  const path = join(ctx.work, "ledger", "validator.log");
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, "utf8").split("\n").filter((l) => l.includes(" ERROR "));
  return [...new Set(lines.map((l) => l.replace(/^\[[^\]]*ERROR\s+/, "").slice(0, 200)))].slice(0, 10);
}

async function closePhase(ctx: Ctx, phase: number, winner: string, setup: string, outcomes: readonly Outcome[]): Promise<PhaseEvidence> {
  const init = parsed(readFileSync(join(ctx.work, "init.json"), "utf8"));
  const donation = /donation signature: (\S+)/.exec(setup)?.[1] ?? "";
  const txs: Tx[] = [
    { label: `phase ${phase}: init`, signature: text(init, "signature") },
    { label: `phase ${phase}: donation`, signature: donation },
    ...outcomes.flatMap((o) => o.txs),
  ];
  return { phase, winner, setup, transactions: await readTransactions(ctx, txs), logErrors: logErrors(ctx) };
}

async function rehearse(ctx: Ctx, outcomes: Outcome[], phases: PhaseEvidence[]): Promise<void> {
  const so = process.env.BATON_POT_SO ?? join(ctx.root, "programs/baton_pot/target/sbf/devnet/baton_pot.so");
  const w1 = await memoryWallet();
  const setup1 = await startPhase(ctx, 1, w1);
  const first: Outcome[] = [await tooLate(ctx, w1), await noWinner(ctx)];
  const paid = await lateDonationPaid(ctx, w1);
  first.push(paid.outcome, await alreadyPaid(ctx, paid.settled));
  outcomes.push(...first);
  phases.push(await closePhase(ctx, 1, w1, setup1, first));

  for (const [phase, distinct] of [[2, false], [3, true]] as const) {
    const wallet = await memoryWallet();
    const setup = await startPhase(ctx, phase, wallet);
    const race = [await concurrentPays(ctx, wallet, distinct)];
    outcomes.push(...race);
    phases.push(await closePhase(ctx, phase, wallet, setup, race));
  }

  const w4 = await memoryWallet();
  const setup4 = await startPhase(ctx, 4, w4);
  const rotated = await rotation(ctx, w4);
  const last = [rotated.outcome, await watchFinal(ctx, rotated.settled, paid.settled.reportPath), await deployAndFreeze(ctx, so)];
  outcomes.push(...last);
  phases.push(await closePhase(ctx, 4, w4, setup4, last));

  const w5 = await memoryWallet();
  const setup5 = await startPhase(ctx, 5, w5);
  const prefunded = [await notAWallet(ctx), await prefundedAta(ctx, w5)];
  outcomes.push(...prefunded);
  phases.push(await closePhase(ctx, 5, w5, setup5, prefunded));
}

async function main(): Promise<number> {
  const ctx = context();
  const evidence = join(ctx.work, "evidence");
  mkdirSync(evidence, { recursive: true });
  const outcomes: Outcome[] = [];
  const phases: PhaseEvidence[] = [];
  let failure: string | null = null;
  try {
    await rehearse(ctx, outcomes, phases);
  } catch (error: unknown) {
    failure = error instanceof Error ? error.message : String(error);
  } finally {
    await validator(ctx, "stop");
    rmSync(join(ctx.work, "keys"), { recursive: true, force: true });
  }
  writeFileSync(join(evidence, "outcomes.json"), toJson(outcomes));
  writeFileSync(join(evidence, "phases.json"), toJson(phases));
  for (const o of outcomes) say(`${o.id} ${o.pass ? "PASS" : "FAIL"} | ${o.title} | ${o.proof}`);
  if (failure !== null) say(`stopped: ${failure}`);
  const passed = failure === null && outcomes.length === SCENARIOS && outcomes.every((o) => o.pass);
  say(`${outcomes.filter((o) => o.pass).length}/${SCENARIOS} scenarios pass; evidence in ${evidence}`);
  return passed ? 0 : 1;
}

if (import.meta.main) process.exitCode = await main();
