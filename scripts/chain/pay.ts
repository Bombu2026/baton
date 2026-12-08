// Pays the day's winner from the pot, or says why not. JSON on stdout.
//   bun scripts/chain/pay.ts --cluster devnet|mainnet|local --day J --result FILE --key FILE [--rpc URL] [--dry-run]
//   bun scripts/chain/pay.ts --plan --cluster devnet --day J --result FILE      (no key: checks only)
// devnet and mainnet take a report the verifier read from Arweave. A --links report passes on
// local, on devnet with --allow-file-report, never on mainnet.
// Exit 0: paid, already paid, nothing to pay now, ready (plan) or dry run. Exit 1: refused or
// failed. Exit 2: bad arguments or an unreadable verifier report.
import { parseArgs, parseU64 } from "./lib/args";
import { defaultCliDeps, printed, runEntry, secretValues, sendDepsOf, usage, type CliDeps, type CliResult } from "./lib/cli";
import { resolveCluster } from "./lib/cluster";
import { DEFAULT_MAX_PRICE_MICROLAMPORTS, DEFAULT_PRICE_MICROLAMPORTS, runPay, type PayMode } from "./lib/pay";
import { readVerifierReport } from "./lib/report";
import { DEFAULT_MAX_BUILDS } from "./lib/submit";

export const PAY_USAGE = [
  "usage: bun scripts/chain/pay.ts --cluster devnet|mainnet|local --day J --result FILE (--key FILE | --plan)",
  "         [--rpc URL] [--dry-run] [--price MICROLAMPORTS] [--max-price MICROLAMPORTS] [--allow-file-report]",
  "  --result  the JSON the verifier printed for day J, with --arweave on devnet and mainnet",
  "  --key     the path to the result key: a file holding a Solana CLI keypair (JSON) or its 64 bytes in base58",
  "  --plan    checks State, the window and the report without a key, and says ready or why not",
  "  --dry-run simulates the payment and sends nothing",
  "  --allow-file-report  devnet only: accepts a report the verifier made with --links",
].join("\n");

const SPEC = {
  values: ["--cluster", "--day", "--result", "--key", "--rpc", "--price", "--max-price"],
  flags: ["--plan", "--dry-run", "--allow-file-report"],
} as const;

export async function payMain(argv: readonly string[], deps: CliDeps): Promise<CliResult> {
  const args = parseArgs(argv, SPEC);
  if (!args.ok) return usage(args.error, PAY_USAGE);
  const { values, flags } = args.value;
  const allowFileReport = flags.has("--allow-file-report");
  if (allowFileReport && values.get("--cluster") === "mainnet") return usage("--allow-file-report is refused on mainnet: pay from a report read from Arweave", PAY_USAGE);
  const cluster = resolveCluster(values.get("--cluster"), values.get("--rpc"));
  if (!cluster.ok) return usage(cluster.error, PAY_USAGE);
  const day = parseU64(values.get("--day"), "--day");
  if (!day.ok || day.value === null) return usage(day.ok ? "--day is required" : day.error, PAY_USAGE);
  const price = parseU64(values.get("--price"), "--price");
  if (!price.ok) return usage(price.error, PAY_USAGE);
  const maxPrice = parseU64(values.get("--max-price"), "--max-price");
  if (!maxPrice.ok) return usage(maxPrice.error, PAY_USAGE);
  const resultPath = values.get("--result");
  if (resultPath === undefined) return usage("--result is required: the verifier output for the day", PAY_USAGE);
  if (flags.has("--plan") && flags.has("--dry-run")) return usage("--plan and --dry-run exclude each other", PAY_USAGE);
  const mode: PayMode = flags.has("--plan") ? "plan" : flags.has("--dry-run") ? "dry-run" : "send";
  const keyPath = values.get("--key");
  if (mode !== "plan" && keyPath === undefined) return usage("--key is required, except with --plan", PAY_USAGE);
  if (mode === "plan" && keyPath !== undefined) return usage("--plan takes no key", PAY_USAGE);
  const report = await readVerifierReport(deps.readFile, resultPath);
  if (!report.ok) return usage(report.error, PAY_USAGE);
  const signer = keyPath === undefined ? null : await deps.loadKey(keyPath);
  const { rpcUrl } = cluster.value;
  const result = await runPay(
    { rpc: deps.rpc(rpcUrl), history: deps.history(rpcUrl), now: deps.now, ...sendDepsOf(deps) },
    {
      cluster: cluster.value.name,
      config: cluster.value.config,
      day: day.value,
      report: report.value,
      signer,
      mode,
      priceMicroLamports: price.value ?? DEFAULT_PRICE_MICROLAMPORTS,
      maxPriceMicroLamports: maxPrice.value ?? DEFAULT_MAX_PRICE_MICROLAMPORTS,
      maxBuilds: DEFAULT_MAX_BUILDS,
      allowFileReport,
    },
  );
  return printed(result.code, result.output);
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  await runEntry(() => payMain(argv, defaultCliDeps()), secretValues(argv));
}
