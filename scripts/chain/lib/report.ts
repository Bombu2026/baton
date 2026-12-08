import { addressToBase58, isOnSolanaCurve, parseAddress, type Address } from "@baton/chain";
import { base64UrlEncode, err, ok, sha256, type Result } from "@baton/engine";

// What the scripts read in the output of `bun packages/verifier/src/cli.ts`, with `--links DIR`
// or `--arweave NETWORK` (cli-core.ts, cli-arweave.ts). Only `payable` may be paid: the best
// valid run whose guest key is linked to a wallet that day (settle.ts).

export type PayableRun = { readonly id: string; readonly player: string; readonly score: number; readonly wallet: string };
export type VerifierReport = {
  readonly day: number;
  readonly network: "devnet" | "mainnet" | null;
  /** "arweave" when the report holds `source`, as `--arweave` prints it; "files" for `--links`. */
  readonly origin: "arweave" | "files";
  /** `complete` of the ranking, and `source.complete` with --arweave: false means do not pay. */
  readonly complete: boolean;
  /** The day holds over 10,000 items: the verifier names nobody, and that is its verdict. */
  readonly saturated: boolean;
  readonly digest: string;
  readonly payable: PayableRun | null;
  /** base64url SHA-256 of the file bytes, as published: anyone with the file recomputes it. */
  readonly listId: string;
};
export type WinnerError = "invalid-base58" | "invalid-length" | "non-canonical" | "off-curve";

export const MAX_REPORT_BYTES = 16 * 1024 * 1024;
const DIGEST = /^[0-9a-f]{64}$/;
const MAX_TEXT = 128;

type Json = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= MAX_TEXT;

function payableOf(value: unknown): Result<PayableRun | null, string> {
  if (value === null) return ok(null);
  if (!isRecord(value)) return err("payable must be null or an object");
  const { id, player, score, wallet } = value;
  if (!isText(id) || !isText(player) || !isText(wallet)) return err("payable needs id, player and wallet strings");
  if (typeof score !== "number" || !Number.isSafeInteger(score)) return err("payable.score must be an integer");
  return ok({ id, player, score, wallet });
}

function completeOf(report: Json): Result<boolean, string> {
  if (typeof report.complete !== "boolean") return err("complete must be a boolean");
  if (report.source === undefined) return ok(report.complete);
  if (!isRecord(report.source) || typeof report.source.complete !== "boolean") return err("source.complete must be a boolean");
  return ok(report.complete && report.source.complete);
}

function saturatedOf(report: Json): Result<boolean, string> {
  if (report.blocked === undefined || report.blocked === null) return ok(false);
  if (report.blocked !== "saturated") return err("blocked must be null or saturated");
  return report.payable === null ? ok(true) : err("a saturated report names no payable run");
}

function networkOf(value: unknown): Result<VerifierReport["network"], string> {
  if (value === undefined) return ok(null);
  return value === "devnet" || value === "mainnet" ? ok(value) : err("network must be devnet or mainnet");
}

export function parseVerifierReport(bytes: Uint8Array): Result<VerifierReport, string> {
  if (bytes.length > MAX_REPORT_BYTES) return err(`the verifier report is over ${MAX_REPORT_BYTES} bytes`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return err("the verifier report is not UTF-8 JSON");
  }
  if (!isRecord(parsed)) return err("the verifier report is not an object");
  const { day, digest } = parsed;
  if (typeof day !== "number" || !Number.isSafeInteger(day) || day < 0) return err("day must be an integer >= 0");
  if (typeof digest !== "string" || !DIGEST.test(digest)) return err("digest must be 64 lowercase hex characters");
  const complete = completeOf(parsed);
  if (!complete.ok) return complete;
  const network = networkOf(parsed.network);
  if (!network.ok) return network;
  const payable = payableOf(parsed.payable);
  if (!payable.ok) return payable;
  const saturated = saturatedOf(parsed);
  if (!saturated.ok) return saturated;
  const origin = parsed.source === undefined ? "files" : "arweave";
  return ok({ day, network: network.value, origin, complete: complete.value, saturated: saturated.value, digest, payable: payable.value, listId: base64UrlEncode(sha256(bytes)) });
}

// The winner as the pot will pay it: base58 of 32 bytes, written canonically (the text the
// verifier published is exactly the address encoded back), and on the curve: a wallet key.
export function parseWinner(text: string): Result<Address, WinnerError> {
  const parsed = parseAddress(text);
  if (!parsed.ok) return parsed;
  if (addressToBase58(parsed.value) !== text) return err("non-canonical");
  return isOnSolanaCurve(parsed.value) ? ok(parsed.value) : err("off-curve");
}

// Reads the verifier output by its path. Every failure is a message for a usage error.
export async function readVerifierReport(readFile: (path: string) => Promise<Uint8Array>, path: string): Promise<Result<VerifierReport, string>> {
  let bytes: Uint8Array;
  try {
    bytes = await readFile(path);
  } catch {
    return err(`cannot read the verifier report ${path}`);
  }
  const report = parseVerifierReport(bytes);
  return report.ok ? report : err(`the verifier report is invalid: ${report.error}`);
}
