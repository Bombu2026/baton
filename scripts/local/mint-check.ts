// Compares the local test mint to the dump of the real mint, both from `solana account --output json`.
//   bun scripts/local/mint-check.ts --real FILE --copy FILE
// Exit 0: equal once the supply and the two self-pointing mint fields are masked. 1: differ. 2: usage.
import { parseArgs } from "../chain/lib/args";
import { toJson } from "../chain/lib/cli";
import { compareMints, parseAccountDump } from "./lib/mint";

const USAGE = "usage: bun scripts/local/mint-check.ts --real FILE --copy FILE\n";

async function main(argv: readonly string[]): Promise<number> {
  const args = parseArgs(argv, { values: ["--real", "--copy"] });
  const realPath = args.ok ? args.value.values.get("--real") : undefined;
  const copyPath = args.ok ? args.value.values.get("--copy") : undefined;
  if (realPath === undefined || copyPath === undefined) {
    process.stderr.write(USAGE);
    return 2;
  }
  const real = parseAccountDump(await Bun.file(realPath).text());
  const copy = parseAccountDump(await Bun.file(copyPath).text());
  if (!real.ok || !copy.ok) {
    process.stderr.write(`cannot read a dump: ${real.ok ? "" : real.error} ${copy.ok ? "" : copy.error}\n`);
    return 2;
  }
  const result = compareMints(real.value, copy.value);
  process.stdout.write(toJson({ real: real.value.pubkey, copy: copy.value.pubkey, ...result }));
  return result.equal ? 0 : 1;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
