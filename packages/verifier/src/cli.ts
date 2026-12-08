// CLI entry. It reads files, so it imports Node built-ins: browsers use ./index.ts instead.
import type { Fetch } from "@baton/storage";
import { parseCliArgs, runCli, usageError, type CliOutput } from "./cli-core";
import { loadGames, type Importer } from "./registry-loader";

export { executeCli, HEIGHTS_FILE, MAX_FILE_BYTES, parseCliArgs, runCli, USAGE, type CliArgs, type CliDeps, type CliOutput } from "./cli-core";

// The specifier is a runtime string so that the type checker does not require @baton/games to exist yet.
export const importGames: Importer = (specifier) => import(specifier);

/** `fetch` is only used by `--arweave`, to read the gateways. */
export async function main(argv: readonly string[], importer: Importer = importGames, fetch: Fetch = globalThis.fetch): Promise<CliOutput> {
  const args = parseCliArgs(argv);
  if (!args.ok) return usageError(args.error);
  const games = await loadGames(importer);
  if (!games.ok) return { code: 2, stdout: "", stderr: `${games.error}\n` };
  return runCli(args.value, games.value, { fetch });
}

if (import.meta.main) {
  const output = await main(process.argv.slice(2));
  process.stdout.write(output.stdout);
  process.stderr.write(output.stderr);
  process.exitCode = output.code;
}
