// Watches the pot. Reads only. JSON on stdout; one line per alert on stderr.
//   bun scripts/chain/watch.ts --cluster devnet|mainnet|local [--day J] [--result FILE] [--min-lamports N] [--rpc URL]
// Exit 0: nothing to report. Exit 1: at least one alert. Exit 2: bad arguments.
import { parseArgs, parseU64 } from "./lib/args";
import { defaultCliDeps, runEntry, toJson, usage, type CliDeps, type CliResult } from "./lib/cli";
import { resolveCluster } from "./lib/cluster";
import { readVerifierReport, type VerifierReport } from "./lib/report";
import { DEFAULT_MIN_LAMPORTS, runWatch } from "./lib/watch";
import { payableDayAt } from "./lib/window";

export const WATCH_USAGE = [
  "usage: bun scripts/chain/watch.ts --cluster devnet|mainnet|local [--day J] [--result FILE] [--min-lamports N] [--rpc URL]",
  "  --day     the day to check; by default the one whose payout window is open",
  "  --result  the verifier output for that day: without it, only State and the key balance are checked",
  `  --min-lamports  alert under this balance of the result key (default ${DEFAULT_MIN_LAMPORTS})`,
].join("\n");

const SPEC = { values: ["--cluster", "--day", "--result", "--min-lamports", "--rpc"] } as const;

export async function watchMain(argv: readonly string[], deps: CliDeps): Promise<CliResult> {
  const args = parseArgs(argv, SPEC);
  if (!args.ok) return usage(args.error, WATCH_USAGE);
  const { values } = args.value;
  const cluster = resolveCluster(values.get("--cluster"), values.get("--rpc"));
  if (!cluster.ok) return usage(cluster.error, WATCH_USAGE);
  const dayArg = parseU64(values.get("--day"), "--day");
  if (!dayArg.ok) return usage(dayArg.error, WATCH_USAGE);
  const day = dayArg.value ?? payableDayAt(deps.now());
  if (day === null) return usage("no payout window is open yet: pass --day", WATCH_USAGE);
  const minLamports = parseU64(values.get("--min-lamports"), "--min-lamports");
  if (!minLamports.ok) return usage(minLamports.error, WATCH_USAGE);
  const resultPath = values.get("--result");
  let report: VerifierReport | null = null;
  if (resultPath !== undefined) {
    const read = await readVerifierReport(deps.readFile, resultPath);
    if (!read.ok) return usage(read.error, WATCH_USAGE);
    report = read.value;
  }
  const { rpcUrl, name, config } = cluster.value;
  const result = await runWatch(
    { rpc: deps.rpc(rpcUrl), history: deps.history(rpcUrl), now: deps.now },
    { cluster: name, config, day, report, minLamports: minLamports.value ?? DEFAULT_MIN_LAMPORTS },
  );
  const stderr = result.output.alerts.map((a) => `alert ${a.code}: ${a.message}\n`).join("");
  return { code: result.code, stdout: toJson(result.output), stderr };
}

if (import.meta.main) await runEntry(() => watchMain(process.argv.slice(2), defaultCliDeps()));
