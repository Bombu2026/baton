import { base64UrlDecode } from "./base64url";
import { isBase58 } from "./base58";
import { concatBytes, isU32, u32le, utf8 } from "./bytes";
import { err, ok, type Result } from "./result";

/**
 * Ties the runs of one guest key, for one day, to a wallet. The guest key signs it; the wallet
 * signs nothing. Only the holder of the guest key can produce it, so nobody can claim another
 * player's runs. The signature is checked outside the core (`@baton/verifier`), by Web Crypto.
 */
export interface WalletLink {
  readonly format: 1;
  readonly guest: string;
  readonly wallet: string;
  readonly day: number;
  readonly signature: string;
}

export type LinkParseCode =
  | "too-large"
  | "invalid-json"
  | "not-object"
  | "missing-field"
  | "unknown-field"
  | "invalid-field"
  | "unsupported-format"
  | "non-canonical";

export interface LinkParseError {
  readonly code: LinkParseCode;
  readonly field: string;
}

export const MAX_LINK_BYTES = 1024;
export const LINK_SIGNATURE_BYTES = 64;

const LINK_TAG = utf8("baton/link/v1");
const KEY_BYTES = 32;
const MIN_KEY_CHARS = 32;
const MAX_KEY_CHARS = 44;
const SIGNATURE_CHARS = 86;

const FIELDS = ["format", "guest", "wallet", "day", "signature"] as const;
type Field = (typeof FIELDS)[number];

const isKeyText = (v: unknown): boolean =>
  typeof v === "string" && v.length >= MIN_KEY_CHARS && v.length <= MAX_KEY_CHARS && isBase58(v);

function isSignatureText(v: unknown): boolean {
  if (typeof v !== "string" || v.length !== SIGNATURE_CHARS) return false;
  const bytes = base64UrlDecode(v);
  return bytes.ok && bytes.value.length === LINK_SIGNATURE_BYTES;
}

const VALIDATORS: Readonly<Record<Exclude<Field, "format">, (v: unknown) => boolean>> = {
  guest: isKeyText,
  wallet: isKeyText,
  day: (v) => typeof v === "number" && isU32(v),
  signature: isSignatureText,
};

const fail = (code: LinkParseCode, field = ""): Result<never, LinkParseError> => err({ code, field });

function parseText(text: string): Result<unknown, LinkParseError> {
  if (text.length > MAX_LINK_BYTES || utf8(text).length > MAX_LINK_BYTES) return fail("too-large");
  try {
    const value: unknown = JSON.parse(text);
    return ok(value);
  } catch {
    return fail("invalid-json");
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function readFields(source: Record<string, unknown>): Result<Record<Field, unknown>, LinkParseError> {
  for (const key of Reflect.ownKeys(source)) {
    if (typeof key !== "string" || !(FIELDS as readonly string[]).includes(key)) return fail("unknown-field", String(key));
  }
  const values: Partial<Record<Field, unknown>> = {};
  for (const field of FIELDS) {
    if (!Object.hasOwn(source, field)) return fail("missing-field", field);
    values[field] = source[field];
  }
  return ok(values as Record<Field, unknown>);
}

/** Shape only, like `parseReplay`: the keys are checked on the curve and the signature by `verifyLink`. */
export function parseLink(input: unknown): Result<WalletLink, LinkParseError> {
  const raw = typeof input === "string" ? parseText(input) : ok(input);
  if (!raw.ok) return raw;
  if (!isPlainObject(raw.value)) return fail("not-object");
  const read = readFields(raw.value);
  if (!read.ok) return read;
  const v = read.value;
  if (v.format !== 1) return fail("unsupported-format", "format");
  for (const field of FIELDS) {
    if (field !== "format" && !VALIDATORS[field](v[field])) return fail("invalid-field", field);
  }
  const link = Object.freeze({ ...v, format: 1 }) as WalletLink;
  if (typeof input === "string" && input !== serializeLink(link)) return fail("non-canonical");
  return ok(link);
}

export function serializeLink(link: WalletLink): string {
  return JSON.stringify({ format: link.format, guest: link.guest, wallet: link.wallet, day: link.day, signature: link.signature });
}

/** The bytes the guest key signs: tag, app salt, day, guest key, wallet. Fixed sizes, so no two readings. */
export function linkMessage(appSalt: Uint8Array, day: number, guest32: Uint8Array, wallet32: Uint8Array): Uint8Array {
  if (appSalt.length !== KEY_BYTES || guest32.length !== KEY_BYTES || wallet32.length !== KEY_BYTES) {
    throw new RangeError("linkMessage: app salt, guest key and wallet must be 32 bytes");
  }
  return concatBytes(LINK_TAG, appSalt, u32le(day), guest32, wallet32);
}
