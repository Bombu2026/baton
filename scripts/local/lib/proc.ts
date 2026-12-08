import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { base58Encode } from "@baton/engine";

// What the rehearsal shares: paths, the local RPC, and a way to run the real command lines.

export type Ran = { readonly code: number; readonly stdout: string; readonly stderr: string };
export type Ctx = {
  readonly root: string;
  readonly work: string;
  readonly keys: string;
  readonly rpc: string;
  readonly cfg: string;
};

export function context(): Ctx {
  const root = join(import.meta.dir, "../../..");
  const work = process.env.BATON_LOCAL_DIR ?? join(tmpdir(), "baton-local");
  const keys = process.env.BATON_KEYS_DIR ?? join(homedir(), ".config/solana/baton-devnet");
  return { root, work, keys, rpc: "http://127.0.0.1:8899", cfg: join(work, "cli-config.yml") };
}

export async function exec(ctx: Ctx, cmd: readonly string[]): Promise<Ran> {
  const proc = Bun.spawn([...cmd], { cwd: ctx.root, env: { ...process.env, BATON_LOCAL_DIR: ctx.work }, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { code, stdout, stderr };
}

export const bun = (ctx: Ctx, script: string, ...args: readonly string[]): Promise<Ran> => exec(ctx, ["bun", join(ctx.root, script), ...args]);
export const sol = (ctx: Ctx, ...args: readonly string[]): Promise<Ran> => exec(ctx, ["solana", "-C", ctx.cfg, "-u", ctx.rpc, ...args]);
export const spl = (ctx: Ctx, ...args: readonly string[]): Promise<Ran> => exec(ctx, ["spl-token", "-C", ctx.cfg, "-u", ctx.rpc, ...args]);

type Json = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

export function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// `get(x, "a.b.0")`: a path into parsed JSON, undefined when absent.
export function get(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((at, key) => (Array.isArray(at) ? at[Number(key)] : isRecord(at) ? at[key] : undefined), value);
}

export const text = (value: unknown, path: string): string => String(get(value, path) ?? "");

/** A wallet address drawn in memory; its private key is not extractable and is dropped. */
export async function memoryWallet(): Promise<string> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])) as CryptoKeyPair;
  return base58Encode(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
}

/** The last base58 signature printed by a Solana CLI command. */
export const lastSignature = (output: string): string => output.match(/[1-9A-HJ-NP-Za-km-z]{86,88}/g)?.at(-1) ?? "";
