import { createRpcClient, type RpcClient, type Signer } from "@baton/chain";
import { createHistoryReader, type HistoryReader } from "./history";
import { loadSigner } from "./key";
import { unixNow } from "./window";

export type ExitCode = 0 | 1 | 2;
export type CliResult = { readonly code: ExitCode; readonly stdout: string; readonly stderr: string };

// Every effect an entry point has, so tests run it against a fake chain and in-memory files.
export type CliDeps = {
  readonly readFile: (path: string) => Promise<Uint8Array>;
  readonly loadKey: (path: string) => Promise<Signer>;
  readonly rpc: (url: string) => RpcClient;
  readonly history: (url: string) => HistoryReader;
  readonly now: () => bigint;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly pollIntervalMs?: number;
};

export function defaultCliDeps(): CliDeps {
  return {
    readFile: async (path) => new Uint8Array(await Bun.file(path).arrayBuffer()),
    loadKey: (path) => loadSigner(path),
    rpc: (url) => createRpcClient({ url }),
    history: (url) => createHistoryReader({ url }),
    now: unixNow,
  };
}

// The pieces of CliDeps the send loop takes, without undefined members.
export function sendDepsOf(deps: CliDeps): { readonly sleep?: (ms: number) => Promise<void>; readonly pollIntervalMs?: number } {
  return {
    ...(deps.sleep === undefined ? {} : { sleep: deps.sleep }),
    ...(deps.pollIntervalMs === undefined ? {} : { pollIntervalMs: deps.pollIntervalMs }),
  };
}

export const toJson = (value: unknown): string =>
  `${JSON.stringify(value, (_key, v: unknown) => (typeof v === "bigint" ? v.toString() : v), 2)}\n`;

export const printed = (code: ExitCode, value: unknown): CliResult => ({ code, stdout: toJson(value), stderr: "" });

export const usage = (message: string, help: string): CliResult => ({ code: 2, stdout: "", stderr: `${message}\n${help}\n` });

// The options whose value is a key or the path to one. A key typed in place of a path must not
// come back in an error, a usage line or the JSON.
export const KEY_OPTIONS: readonly string[] = ["--key", "--payer", "--cold-key", "--new-key"];
const REDACTED = "[redacted]";

// The word after each key option, as typed: parseArgs may have read it as something else.
export function secretValues(argv: readonly string[]): readonly string[] {
  return argv.flatMap((arg, i) => {
    const value = argv[i + 1];
    return KEY_OPTIONS.includes(arg) && value !== undefined && value !== "" ? [value] : [];
  });
}

// Each secret goes, raw and as JSON escapes it. The longest first: one may hold another.
function redact(text: string, secrets: readonly string[]): string {
  const forms = secrets.flatMap((s) => [s, JSON.stringify(s).slice(1, -1)]).filter((f) => f.length > 0);
  return [...new Set(forms)].sort((a, b) => b.length - a.length).reduce((out, form) => out.split(form).join(REDACTED), text);
}

// Runs an entry point to its result. An unexpected error (the RPC down, a key refused) exits 1
// with its message only. The values of the key options are then blanked out of both streams.
export async function settle(main: () => Promise<CliResult>, secrets: readonly string[] = []): Promise<CliResult> {
  let result: CliResult;
  try {
    result = await main();
  } catch (error: unknown) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
    result = { code: 1, stdout: toJson({ status: "error", detail }), stderr: `${detail}\n` };
  }
  return { code: result.code, stdout: redact(result.stdout, secrets), stderr: redact(result.stderr, secrets) };
}

// Runs an entry point: its JSON goes to stdout, its message to stderr.
export async function runEntry(main: () => Promise<CliResult>, secrets: readonly string[] = []): Promise<void> {
  const result = await settle(main, secrets);
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.code;
}
