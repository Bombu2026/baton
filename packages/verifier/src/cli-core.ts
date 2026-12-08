import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  APP_SALT_DEV,
  err,
  fromHex,
  ok,
  parseReplay,
  sha256,
  toHex,
  verifyReplay,
  type Result,
} from "@baton/engine";
import { DEFAULT_GATEWAYS, isNetwork, type Fetch } from "@baton/storage";
import { networkSalt } from "./app-salt";
import { arweaveExitCode, arweaveReport, replayCheck, saturationNotes, settleFromArweave, type ArweaveArgs } from "./cli-arweave";
import type { StoredLink } from "./link";
import { rankDay } from "./rank";
import type { LoadedGames } from "./registry-loader";
import { settleDay } from "./settle";
import type { StoredReplay } from "./store";

export const HEIGHTS_FILE = "heights.json";
export const USAGE = [
  "usage: bun packages/verifier/src/cli.ts <replay.json | directory> [--links DIR] [--day N] [--limit N] [--max-replays N] [--salt HEX64]",
  "       bun packages/verifier/src/cli.ts --arweave <devnet|mainnet> --day N [--gateways URL,URL] [--limit N] [--max-replays N] [--salt HEX64]",
  "  A file holds one run exactly as deposited. Its id is the SHA-256 of its bytes.",
  `  A directory holds the day's runs as deposited and ${HEIGHTS_FILE}, written by the fetcher: {"<file>.json": <block height>}.`,
  "  The game ranked is the one the calendar schedules for the day.",
  `  --links DIR holds the day's wallet links, laid out the same way with their own ${HEIGHTS_FILE}.`,
  "  Only \"payable\" may be paid: the best valid run whose guest key has a valid link that day. It needs --links or --arweave.",
  `  --arweave reads the day's runs and links from Arweave, by default from ${DEFAULT_GATEWAYS.join(" and ")}, checks every item`,
  "  against its own signature, then settles the day. It exits 0 only when a run is payable and every gateway listed to the end,",
  "  or when a gateway lists 10,000 items of one kind in the day: the report says blocked \"saturated\" and nobody is paid.",
  "  With --arweave the salt is the network's, SHA-256 of \"baton/app-salt/v1\" and its program id: --salt may only repeat it.",
].join("\n");
export const MAX_FILE_BYTES = 1_048_576;

export interface CliArgs {
  /** The run file or directory. Empty with `arweave`. */
  readonly path: string;
  /** The directory of the day's wallet links. Absent: nobody is payable. */
  readonly links?: string;
  /** Read the day from Arweave instead of `path`. */
  readonly arweave?: ArweaveArgs;
  readonly day: number | null;
  readonly limit: number;
  readonly maxReplays: number | null;
  readonly salt: Uint8Array;
}

export interface CliOutput {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** What the command line reaches outside the process. Only `--arweave` uses it, to read. */
export interface CliDeps {
  readonly fetch: Fetch;
}

const FLAGS = ["--day", "--limit", "--max-replays", "--salt", "--links", "--arweave", "--gateways"] as const;
const ORIGIN_PATTERN = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?$/;
const UINT_PATTERN = /^\d{1,10}$/;
const MAX_U32 = 0xffffffff;
const SALT_BYTES = 32;
const EXIT_VALID = 0;
const EXIT_INVALID = 1;
const EXIT_USAGE = 2;

function parseUint(text: string | undefined, min: number): number | null | undefined {
  if (text === undefined) return null;
  const value = UINT_PATTERN.test(text) ? Number(text) : Number.NaN;
  return value >= min && value <= MAX_U32 ? value : undefined;
}

function splitArgs(args: readonly string[]): Result<{ paths: string[]; flags: Map<string, string> }, string> {
  const paths: string[] = [];
  const flags = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!arg.startsWith("--")) {
      paths.push(arg);
      continue;
    }
    if (!(FLAGS as readonly string[]).includes(arg)) return err(`unknown option ${arg}`);
    const value = args[i + 1];
    if (value === undefined) return err(`${arg} needs a value`);
    flags.set(arg, value);
    i++;
  }
  return ok({ paths, flags });
}

function parseGateways(text: string | undefined): Result<readonly string[], string> {
  if (text === undefined) return ok(DEFAULT_GATEWAYS);
  const gateways = text.split(",");
  if (!gateways.every((g) => ORIGIN_PATTERN.test(g)) || new Set(gateways).size !== gateways.length) {
    return err("--gateways takes distinct https origins separated by commas, like https://arweave.net");
  }
  return ok(gateways);
}

function parseArweave(flags: ReadonlyMap<string, string>, paths: readonly string[]): Result<ArweaveArgs | null, string> {
  const network = flags.get("--arweave");
  if (network === undefined) return flags.has("--gateways") ? err("--gateways needs --arweave") : ok(null);
  if (!isNetwork(network)) return err("--arweave takes devnet or mainnet");
  if (paths.length > 0) return err("--arweave reads the day from Arweave: give no file or directory");
  if (flags.has("--links")) return err("--arweave reads the wallet links from Arweave too: drop --links");
  const gateways = parseGateways(flags.get("--gateways"));
  return gateways.ok ? ok({ network, gateways: gateways.value }) : gateways;
}

// With --arweave the salt is the network's, derived from its program id: a run or a link of one
// deployment never settles another. Without it, --salt or the development salt.
function parseSalt(hex: string | undefined, arweave: ArweaveArgs | null): Result<Uint8Array, string> {
  const given = hex === undefined ? null : fromHex(hex);
  if (given !== null && (!given.ok || given.value.length !== SALT_BYTES)) return err("--salt must be 64 hex characters");
  if (arweave === null) return ok(given?.value ?? APP_SALT_DEV);
  const salt = networkSalt(arweave.network);
  if (given !== null && toHex(given.value) !== toHex(salt)) return err(`--salt is not the ${arweave.network} salt: --arweave derives it from the program id`);
  return ok(salt);
}

export function parseCliArgs(args: readonly string[]): Result<CliArgs, string> {
  const split = splitArgs(args);
  if (!split.ok) return split;
  const { paths, flags } = split.value;
  const arweave = parseArweave(flags, paths);
  if (!arweave.ok) return arweave;
  if (arweave.value === null && paths.length !== 1) return err("expected exactly one replay file or directory");
  const day = parseUint(flags.get("--day"), 0);
  if (day === undefined) return err("--day must be an integer day number");
  if (arweave.value !== null && day === null) return err("--arweave needs --day: the day to read");
  const limit = parseUint(flags.get("--limit"), 1);
  if (limit === undefined) return err("--limit must be an integer >= 1");
  const maxReplays = parseUint(flags.get("--max-replays"), 1);
  if (maxReplays === undefined) return err("--max-replays must be an integer >= 1");
  const salt = parseSalt(flags.get("--salt"), arweave.value);
  if (!salt.ok) return salt;
  const links = flags.get("--links");
  if (links === "") return err("--links needs a directory");
  const optional = { ...(links === undefined ? {} : { links }), ...(arweave.value === null ? {} : { arweave: arweave.value }) };
  return ok({ path: paths[0] ?? "", day, limit: limit ?? 1, maxReplays, salt: salt.value, ...optional });
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const usage = (message: string): CliOutput => ({ code: EXIT_USAGE, stdout: "", stderr: `${message}\n` });

// The run is the file's text as deposited; its id is the hash of those bytes, never a field inside.
function readDeposit(path: string): { readonly id: string; readonly text: string } {
  const bytes = new Uint8Array(readFileSync(path));
  return { id: toHex(sha256(bytes)), text: new TextDecoder().decode(bytes) };
}

const fileReport = (valid: boolean, fields: Record<string, unknown>): CliOutput => ({
  code: valid ? EXIT_VALID : EXIT_INVALID,
  stdout: json({ ok: valid, ...fields }),
  stderr: "",
});

// The games a day is ranked with: the engines its calendar entry pins, a retired one included.
// A module loaded without a frozen calendar has no `forDay`: its games stand for every day.
const gamesOn = (games: LoadedGames, day: number): LoadedGames => games.forDay?.(day) ?? games;

function verifyFile(args: CliArgs, games: LoadedGames, size: number): CliOutput {
  if (size > MAX_FILE_BYTES) return fileReport(false, { id: null, reason: "file-too-large", detail: "" });
  const { id, text } = readDeposit(args.path);
  const parsed = parseReplay(text);
  if (!parsed.ok) return fileReport(false, { id, reason: `parse-${parsed.error.code}`, detail: parsed.error.field });
  const replay = parsed.value;
  if (args.day !== null && replay.day !== args.day) return fileReport(false, { id, reason: "wrong-day", detail: String(replay.day) });
  const dayGames = gamesOn(games, replay.day);
  const verdict = verifyReplay(replay, dayGames.registry, { appSalt: args.salt });
  if (!verdict.ok) return fileReport(false, { id, reason: verdict.reason, detail: verdict.detail });
  const calendar = dayGames.gameForDay(replay.day) === replay.game ? "scheduled" : "off-calendar";
  return fileReport(true, { id, game: replay.game, day: replay.day, calendar, player: replay.player, score: verdict.score, stateHash: verdict.stateHash });
}

const isDepositName = (name: string): boolean => name.endsWith(".json") && name !== HEIGHTS_FILE && !/[\\/]/.test(name);
const isHeight = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function readHeights(dir: string): Result<ReadonlyMap<string, number>, string> {
  const path = join(dir, HEIGHTS_FILE);
  if (statSync(path, { throwIfNoEntry: false })?.isFile() !== true) {
    return err(`${HEIGHTS_FILE} is missing from ${dir}: the fetcher writes the block height of each file there`);
  }
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return err(`${HEIGHTS_FILE} is not valid JSON`);
  }
  if (!isPlainObject(value)) return err(`${HEIGHTS_FILE} must map each file name to its block height`);
  const heights = new Map<string, number>();
  for (const [name, height] of Object.entries(value)) {
    if (!isDepositName(name) || !isHeight(height)) return err(`${HEIGHTS_FILE}: "${name}" needs a .json file name and an integer height >= 0`);
    heights.set(name, height);
  }
  return ok(heights);
}

interface IgnoredFile {
  readonly file: string;
  readonly reason: "file-too-large" | "no-height" | "missing-file";
}

interface Deposits {
  readonly entries: readonly StoredReplay[];
  readonly ignored: readonly IgnoredFile[];
  readonly files: Readonly<Record<string, string>>;
}

function readDeposits(dir: string, heights: ReadonlyMap<string, number>): Deposits {
  const entries: StoredReplay[] = [];
  const ignored: IgnoredFile[] = [];
  const files: Record<string, string> = {};
  const names = readdirSync(dir).filter(isDepositName).sort();
  for (const name of names) {
    const path = join(dir, name);
    const stats = statSync(path);
    if (!stats.isFile()) continue;
    const height = heights.get(name);
    if (height === undefined) ignored.push({ file: name, reason: "no-height" });
    else if (stats.size > MAX_FILE_BYTES) ignored.push({ file: name, reason: "file-too-large" });
    else {
      const { id, text } = readDeposit(path);
      files[name] = id;
      entries.push({ id, height, replay: text });
    }
  }
  for (const name of heights.keys()) if (!names.includes(name)) ignored.push({ file: name, reason: "missing-file" });
  return { entries, ignored: ignored.sort((a, b) => (a.file < b.file ? -1 : 1)), files };
}

function inferDay(entries: readonly StoredReplay[]): number | null {
  const days = new Set<number>();
  for (const entry of entries) {
    const parsed = parseReplay(entry.replay);
    if (parsed.ok) days.add(parsed.value.day);
  }
  return days.size === 1 ? [...days][0]! : null;
}

interface LoadedDay {
  readonly day: number;
  readonly deposits: Deposits;
}

function loadDay(args: CliArgs): Result<LoadedDay, CliOutput> {
  const heights = readHeights(args.path);
  if (!heights.ok) return err(usage(heights.error));
  const deposits = readDeposits(args.path, heights.value);
  const day = args.day ?? inferDay(deposits.entries);
  if (day === null) return err(usage("cannot infer the day: the files span several days or none parses; pass --day"));
  return ok({ day, deposits });
}

const rankOptions = (args: CliArgs, games: LoadedGames, day: number) => ({
  day,
  appSalt: args.salt,
  gameForDay: games.gameForDay,
  limit: args.limit,
  ...(args.maxReplays === null ? {} : { maxReplays: args.maxReplays }),
});

function rankDirectory(args: CliArgs, games: LoadedGames): CliOutput {
  const loaded = loadDay(args);
  if (!loaded.ok) return loaded.error;
  const { day, deposits } = loaded.value;
  const dayGames = gamesOn(games, day);
  const result = rankDay(deposits.entries, dayGames.registry, rankOptions(args, dayGames, day));
  const { game, winner, payable, complete, ranking, rejected, unchecked, skipped, replays, digest } = result;
  const report = { day, game, winner, payable, complete, ranking, rejected, unchecked, skipped, replays, ignored: deposits.ignored, files: deposits.files, digest };
  return { code: winner === null ? EXIT_INVALID : EXIT_VALID, stdout: json(report), stderr: "" };
}

function readLinks(dir: string): Result<Deposits, CliOutput> {
  if (statSync(dir, { throwIfNoEntry: false })?.isDirectory() !== true) return err(usage(`cannot read the links directory ${dir}`));
  const heights = readHeights(dir);
  if (!heights.ok) return err(usage(`--links: ${heights.error}`));
  return ok(readDeposits(dir, heights.value));
}

// Ranks by guest key, then pays only a key linked to a wallet that day. The exit code follows `payable`.
async function settleDirectory(args: CliArgs, links: string, games: LoadedGames): Promise<CliOutput> {
  if (statSync(args.path, { throwIfNoEntry: false })?.isDirectory() !== true) return usage(`--links needs the directory of the day's runs: ${args.path} is not one`);
  const loaded = loadDay(args);
  if (!loaded.ok) return loaded.error;
  const linkDeposits = readLinks(links);
  if (!linkDeposits.ok) return linkDeposits.error;
  const { day, deposits } = loaded.value;
  const dayGames = gamesOn(games, day);
  const stored = linkDeposits.value.entries.map((e): StoredLink => ({ id: e.id, height: e.height, link: e.replay }));
  const result = await settleDay(deposits.entries, stored, dayGames.registry, rankOptions(args, dayGames, day));
  const { game, winner, payable, complete, ranking, rejected, unchecked, skipped, replays, digest } = result;
  const linkReport = { ...result.links, files: linkDeposits.value.files, unread: linkDeposits.value.ignored };
  const report = { day, game, winner, payable, complete, ranking, rejected, unchecked, skipped, replays, ignored: deposits.ignored, files: deposits.files, links: linkReport, digest };
  return { code: payable === null ? EXIT_INVALID : EXIT_VALID, stdout: json(report), stderr: "" };
}

export function executeCli(args: CliArgs, games: LoadedGames): CliOutput {
  const stats = statSync(args.path, { throwIfNoEntry: false });
  if (stats === undefined) return usage(`cannot read ${args.path}`);
  return stats.isDirectory() ? rankDirectory(args, games) : verifyFile(args, games, stats.size);
}

// Reads only: GraphQL and /raw on the gateways. Pays nothing and deposits nothing.
async function settleArweave(args: CliArgs, arweave: ArweaveArgs, games: LoadedGames, fetch: Fetch): Promise<CliOutput> {
  if (args.day === null) return usage("--arweave needs --day: the day to read");
  const dayGames = gamesOn(games, args.day);
  const rank = rankOptions(args, dayGames, args.day);
  const { source, settled } = await settleFromArweave(arweave, rank, dayGames, fetch);
  const report = arweaveReport(source, settled, replayCheck(dayGames.registry, rank.appSalt));
  return { code: arweaveExitCode(report), stdout: json(report), stderr: saturationNotes(source) };
}

/**
 * The command line: `executeCli`, with `--links` the settlement of a directory, with `--arweave` the
 * settlement of the day as the gateways list it. Signatures are checked by Web Crypto. Whatever
 * throws, a gateway or a calendar that refuses the day, exits 2 with its reason.
 */
export async function runCli(args: CliArgs, games: LoadedGames, deps: CliDeps = { fetch: globalThis.fetch }): Promise<CliOutput> {
  try {
    if (args.arweave !== undefined) return await settleArweave(args, args.arweave, games, deps.fetch);
    return args.links === undefined ? executeCli(args, games) : await settleDirectory(args, args.links, games);
  } catch (error: unknown) {
    return { code: EXIT_USAGE, stdout: "", stderr: `${error instanceof Error ? error.message : String(error)}\n` };
  }
}

export function usageError(message: string): CliOutput {
  return usage(`${message}\n${USAGE}`);
}
