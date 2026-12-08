import {
  base58Decode,
  base64UrlDecode,
  base64UrlEncode,
  fromHex,
  LINK_SIGNATURE_BYTES,
  linkMessage,
  parseLink,
  parsePubkey,
  serializeLink,
  sha256,
  toHex,
  utf8,
  type LinkParseCode,
  type WalletLink,
} from "@baton/engine";
import { byId } from "./rank-types";
import { isValidEntry, mergeDeposits } from "./rank-screen";

// Ed25519 goes through Web Crypto only: Bun, Node and the browsers of 2025 on. No hand-rolled curve code.
export type LinkCrypto = Pick<SubtleCrypto, "importKey" | "verify">;
export type LinkSigner = Pick<SubtleCrypto, "sign">;

const ED25519 = { name: "Ed25519" } as const;
const KEY_BYTES = 32;

/** A link as deposited: `link` is its text (or an object, read in its canonical form). */
export interface StoredLink {
  readonly id: string;
  readonly height: number;
  readonly link: unknown;
}

export type LinkVerifyReason = "invalid-guest" | "invalid-wallet" | "bad-signature" | "unsupported";

export type LinkVerdict = { readonly ok: true } | { readonly ok: false; readonly reason: LinkVerifyReason; readonly detail: string };

export interface LinkCheckOptions {
  readonly appSalt: Uint8Array;
  /** Defaults to `globalThis.crypto.subtle`. */
  readonly subtle?: LinkCrypto;
}

export interface LinkFields {
  readonly guest: string;
  readonly wallet: string;
  readonly day: number;
}

const defaultSubtle = (): SubtleCrypto | undefined => globalThis.crypto?.subtle;

const refuse = (reason: LinkVerifyReason, detail = ""): LinkVerdict => ({ ok: false, reason, detail });

// Null when this Web Crypto cannot do Ed25519: the caller says so instead of guessing.
async function checkSignature(subtle: LinkCrypto | undefined, publicKey: Uint8Array, signature: Uint8Array, message: Uint8Array): Promise<boolean | null> {
  if (subtle === undefined) return null;
  try {
    const key = await subtle.importKey("raw", new Uint8Array(publicKey), ED25519, false, ["verify"]);
    return await subtle.verify(ED25519, key, new Uint8Array(signature), new Uint8Array(message));
  } catch {
    return null;
  }
}

/** Checks both keys on the curve, then the guest key's signature over the link. */
export async function verifyLink(link: WalletLink, opts: LinkCheckOptions): Promise<LinkVerdict> {
  const guest = parsePubkey(link.guest);
  if (!guest.ok) return refuse("invalid-guest", guest.error);
  const wallet = parsePubkey(link.wallet);
  if (!wallet.ok) return refuse("invalid-wallet", wallet.error);
  if (link.wallet === link.guest) return refuse("invalid-wallet", "same-as-guest");
  const signature = base64UrlDecode(link.signature);
  if (!signature.ok || signature.value.length !== LINK_SIGNATURE_BYTES) return refuse("bad-signature", "length");
  const message = linkMessage(opts.appSalt, link.day, guest.value, wallet.value);
  const valid = await checkSignature(opts.subtle ?? defaultSubtle(), guest.value, signature.value, message);
  if (valid === null) return refuse("unsupported");
  return valid ? { ok: true } : refuse("bad-signature");
}

function keyBytes(name: string, text: string): Uint8Array {
  const bytes = base58Decode(text);
  if (!bytes.ok || bytes.value.length !== KEY_BYTES) throw new RangeError(`signLink: ${name} is not a 32-byte base58 key`);
  return bytes.value;
}

/** Signs a link with the guest's private key. The key never leaves the caller; only the signature does. */
export async function signLink(
  privateKey: CryptoKey,
  fields: LinkFields,
  opts: { readonly appSalt: Uint8Array; readonly subtle?: LinkSigner },
): Promise<WalletLink> {
  const subtle = opts.subtle ?? defaultSubtle();
  if (subtle === undefined) throw new Error("signLink: this environment has no Web Crypto");
  const message = linkMessage(opts.appSalt, fields.day, keyBytes("guest", fields.guest), keyBytes("wallet", fields.wallet));
  const signature = new Uint8Array(await subtle.sign(ED25519, privateKey, new Uint8Array(message)));
  return Object.freeze({ format: 1, guest: fields.guest, wallet: fields.wallet, day: fields.day, signature: base64UrlEncode(signature) });
}

/** The id of a link: the SHA-256 of its canonical text. */
export function linkId(link: WalletLink): string {
  return toHex(sha256(utf8(serializeLink(link))));
}

function hexBytes(hex: string): Uint8Array {
  const bytes = fromHex(hex);
  if (!bytes.ok) throw new Error(`bad constant ${hex}`);
  return bytes.value;
}

// RFC 8032 section 7.1, test 1: the empty message signed by the key of secret 9d61b19d...
const RFC8032_PUBLIC = hexBytes("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
const RFC8032_SIGNATURE = hexBytes(
  "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b",
);

/** True when this Web Crypto verifies the RFC 8032 vector, so links can be checked here. */
export async function ed25519Available(subtle: LinkCrypto | undefined = defaultSubtle()): Promise<boolean> {
  return (await checkSignature(subtle, RFC8032_PUBLIC, RFC8032_SIGNATURE, new Uint8Array(0))) === true;
}

export type LinkRejectReason = "bad-entry" | "duplicate-id" | "wrong-day" | `parse-${LinkParseCode}` | LinkVerifyReason;
/** `conflict`: a later valid link of the same guest to another wallet. `repeat`: to the same wallet. */
export type LinkIgnoreReason = "conflict" | "repeat";

export interface AcceptedLink {
  readonly id: string;
  readonly height: number;
  readonly guest: string;
  readonly wallet: string;
}

export interface RejectedLink {
  readonly id: string;
  readonly reason: LinkRejectReason;
}

export interface IgnoredLink {
  readonly id: string;
  readonly guest: string;
  readonly wallet: string;
  readonly reason: LinkIgnoreReason;
  /** The id of the link that counts for this guest. */
  readonly kept: string;
}

export interface LinkReport {
  readonly accepted: readonly AcceptedLink[];
  readonly rejected: readonly RejectedLink[];
  readonly ignored: readonly IgnoredLink[];
}

export interface LinkResolution extends LinkReport {
  /** Guest key to wallet, for the day. A guest key absent from it is not payable. */
  readonly wallets: ReadonlyMap<string, string>;
}

export interface ResolveOptions extends LinkCheckOptions {
  readonly day: number;
}

interface LinkCandidate {
  readonly id: string;
  readonly height: number;
  readonly link: WalletLink;
}

function linkContent(entry: StoredLink): string {
  if (typeof entry.link === "string") return entry.link;
  const parsed = parseLink(entry.link);
  return parsed.ok ? serializeLink(parsed.value) : `invalid:${parsed.error.code}`;
}

function screenLink(entry: StoredLink, day: number): { readonly candidate: LinkCandidate } | { readonly rejected: RejectedLink } {
  const id = String(entry.id);
  if (!isValidEntry(entry)) return { rejected: { id, reason: "bad-entry" } };
  const parsed = parseLink(entry.link);
  if (!parsed.ok) return { rejected: { id, reason: `parse-${parsed.error.code}` } };
  if (parsed.value.day !== day) return { rejected: { id, reason: "wrong-day" } };
  return { candidate: { id, height: entry.height, link: parsed.value } };
}

const byAge = (a: LinkCandidate, b: LinkCandidate): number => a.height - b.height || byId(a, b);

/**
 * The wallet of each guest key for one day: its first valid link, by height then id. A later valid
 * link to another wallet is ignored and reported, never followed.
 */
export async function resolveLinks(entries: readonly StoredLink[], opts: ResolveOptions): Promise<LinkResolution> {
  const { unique, conflicts } = mergeDeposits(entries, linkContent);
  const screened = unique.map((entry) => screenLink(entry, opts.day));
  const candidates = screened.flatMap((s) => ("candidate" in s ? [s.candidate] : [])).sort(byAge);
  const verdicts = await Promise.all(candidates.map((c) => verifyLink(c.link, opts)));
  const kept = new Map<string, AcceptedLink>();
  const rejected: RejectedLink[] = [
    ...conflicts.map((id): RejectedLink => ({ id, reason: "duplicate-id" })),
    ...screened.flatMap((s) => ("rejected" in s ? [s.rejected] : [])),
  ];
  const ignored: IgnoredLink[] = [];
  candidates.forEach((c, index) => {
    const verdict = verdicts[index]!;
    const { guest, wallet } = c.link;
    if (!verdict.ok) rejected.push({ id: c.id, reason: verdict.reason });
    else {
      const first = kept.get(guest);
      if (first === undefined) kept.set(guest, { id: c.id, height: c.height, guest, wallet });
      else ignored.push({ id: c.id, guest, wallet, reason: wallet === first.wallet ? "repeat" : "conflict", kept: first.id });
    }
  });
  const accepted = [...kept.values()];
  return { wallets: new Map(accepted.map((a) => [a.guest, a.wallet])), accepted, rejected: rejected.sort(byId), ignored };
}
