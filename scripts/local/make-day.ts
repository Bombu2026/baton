// Lays out a day as the fetcher would for the verifier CLI in file mode: DIR/runs and DIR/links,
// each with its heights.json. With --wallet, one real run of the day's game by its bot, under a
// guest key drawn in memory, linked to WALLET. With --empty, nobody played.
//   bun scripts/local/make-day.ts --day J --out DIR (--wallet ADDRESS | --empty)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256, toHex, utf8 } from "@baton/engine";
import { parseArgs, parseU64 } from "../chain/lib/args";
import { toJson } from "../chain/lib/cli";
import { playLinkedRun } from "./lib/run";

const USAGE = "usage: bun scripts/local/make-day.ts --day J --out DIR (--wallet ADDRESS | --empty)\n";
const RUN_HEIGHT = 1_000;
const LINK_HEIGHT = 1_001;
const MAX_DAY = 0xffff_ffffn;

function lay(dir: string, file: string | null, text: string, height: number): void {
  mkdirSync(dir, { recursive: true });
  if (file !== null) writeFileSync(join(dir, file), text);
  writeFileSync(join(dir, "heights.json"), JSON.stringify(file === null ? {} : { [file]: height }));
}

async function main(argv: readonly string[]): Promise<number> {
  const args = parseArgs(argv, { values: ["--day", "--out", "--wallet"], flags: ["--empty"] });
  if (!args.ok) return usage(args.error);
  const { values, flags } = args.value;
  const day = parseU64(values.get("--day"), "--day");
  const out = values.get("--out");
  const wallet = values.get("--wallet");
  if (!day.ok || day.value === null || day.value > MAX_DAY) return usage("--day takes a u32 day number");
  if (out === undefined) return usage("--out is required");
  if ((wallet === undefined) === !flags.has("--empty")) return usage("give --wallet or --empty");
  if (wallet === undefined) {
    lay(join(out, "runs"), null, "", RUN_HEIGHT);
    lay(join(out, "links"), null, "", LINK_HEIGHT);
    process.stdout.write(toJson({ day: day.value, runs: 0 }));
    return 0;
  }
  const played = await playLinkedRun(Number(day.value), wallet);
  lay(join(out, "runs"), "run.json", played.run, RUN_HEIGHT);
  lay(join(out, "links"), "link.json", played.link, LINK_HEIGHT);
  const { game, guest, score } = played;
  process.stdout.write(toJson({ day: day.value, game, guest, wallet, score, runId: toHex(sha256(utf8(played.run))) }));
  return 0;
}

function usage(message: string): number {
  process.stderr.write(`${message}\n${USAGE}`);
  return 2;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
