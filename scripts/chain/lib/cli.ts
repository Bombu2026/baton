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

// Runs an entry point: its JSON goes to stdout, its message to stderr. An unexpected error (the
// RPC down, a key refused) exits 1 with its message only: keys never reach an error text.
export async function runEntry(main: () => Promise<CliResult>): Promise<void> {
  let result: CliResult;
  try {
    result = await main();
  } catch (error: unknown) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
    result = { code: 1, stdout: toJson({ status: "error", detail }), stderr: `${detail}\n` };
  }
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.code;
}
