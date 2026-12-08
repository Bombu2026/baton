// Prints a day number for the workflows, from the clock or from a checked override.
//   bun scripts/chain/day.ts payable [--day N]   the day whose payout window is open (02:00 to 02:00 UTC)
//   bun scripts/chain/day.ts closed  [--day N]   the last day that closed (00:00 UTC)
// An empty --day counts as absent, so a workflow passes its optional input as it is.
import { parseArgs, parseU64 } from "./lib/args";
import { defaultCliDeps, runEntry, usage, type CliDeps, type CliResult } from "./lib/cli";
import { closedDayAt, payableDayAt } from "./lib/window";

export const DAY_USAGE = "usage: bun scripts/chain/day.ts payable|closed [--day N]";
const KINDS: Readonly<Record<string, (now: bigint) => bigint | null>> = { payable: payableDayAt, closed: closedDayAt };
const MAX_DAY = 0xffff_ffffn;

export async function dayMain(argv: readonly string[], deps: Pick<CliDeps, "now">): Promise<CliResult> {
  const args = parseArgs(argv, { values: ["--day"], positionals: 1 });
  if (!args.ok) return usage(args.error, DAY_USAGE);
  const kind = args.value.positionals[0];
  const dayOf = kind === undefined || !Object.hasOwn(KINDS, kind) ? undefined : KINDS[kind];
  if (dayOf === undefined) return usage("give payable or closed", DAY_USAGE);
  const text = args.value.values.get("--day");
  const given = parseU64(text === "" ? undefined : text, "--day");
  if (!given.ok) return usage(given.error, DAY_USAGE);
  const day = given.value ?? dayOf(deps.now());
  if (day === null || day > MAX_DAY) return usage("no such day", DAY_USAGE);
  return { code: 0, stdout: `${day}\n`, stderr: "" };
}

if (import.meta.main) await runEntry(() => dayMain(process.argv.slice(2), defaultCliDeps()));
