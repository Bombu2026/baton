// Creates State, once. The payer is the deployer key, loaded by its path.
//   bun scripts/chain/init.ts --cluster devnet|mainnet|local --payer FILE [--rpc URL] [--dry-run]
// Exit 0: initialized, already initialized or dry run. Exit 1: failed. Exit 2: bad arguments.
import { parseArgs } from "./lib/args";
import { defaultCliDeps, printed, runEntry, secretValues, sendDepsOf, usage, type CliDeps, type CliResult } from "./lib/cli";
import { resolveCluster } from "./lib/cluster";
import { runInit } from "./lib/init";
import { DEFAULT_MAX_BUILDS } from "./lib/submit";

export const INIT_USAGE = [
  "usage: bun scripts/chain/init.ts --cluster devnet|mainnet|local --payer FILE [--rpc URL] [--dry-run]",
  "  --payer  the path to the key that pays the rent of State: a file holding a Solana CLI keypair (JSON) or its 64 bytes in base58",
].join("\n");

const SPEC = { values: ["--cluster", "--payer", "--rpc"], flags: ["--dry-run"] } as const;

export async function initMain(argv: readonly string[], deps: CliDeps): Promise<CliResult> {
  const args = parseArgs(argv, SPEC);
  if (!args.ok) return usage(args.error, INIT_USAGE);
  const { values, flags } = args.value;
  const cluster = resolveCluster(values.get("--cluster"), values.get("--rpc"));
  if (!cluster.ok) return usage(cluster.error, INIT_USAGE);
  const payerPath = values.get("--payer");
  if (payerPath === undefined) return usage("--payer is required", INIT_USAGE);
  const payer = await deps.loadKey(payerPath);
  const { name, config, rpcUrl } = cluster.value;
  const result = await runInit(
    { rpc: deps.rpc(rpcUrl), ...sendDepsOf(deps) },
    { cluster: name, config, payer, dryRun: flags.has("--dry-run"), maxBuilds: DEFAULT_MAX_BUILDS },
  );
  return printed(result.code, result.output);
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  await runEntry(() => initMain(argv, defaultCliDeps()), secretValues(argv));
}
