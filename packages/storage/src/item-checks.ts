import { base64UrlDecode, fromHex, sha256, toHex, type LinkParseCode, type ReplayParseCode } from "@baton/engine";
import { itemIdOf, OWNER_BYTES, SIGNATURE_BYTES, verifyItemSignature, type ItemCrypto } from "./data-item";
import { MAX_DATA_BYTES, readDepositTags, type DepositLabel } from "./deposit-tags";
import type { ListedItem } from "./graphql";
import { hasPow, powSeed } from "./pow";
import type { DepositKind, Network } from "./types";

/**
 * Why an item does not reach the ranking, in the order the checks run.
 * Listed by a gateway in a node no gateway could read: `unreadable`. It leaves the day incomplete.
 * Listing only: `bad-tags`, `wrong-network`, `wrong-kind`, `wrong-day`, `too-large`, `unsupported-item`,
 * `bad-pow`, `id-mismatch`, then the block: `pending`, `before-day`, `after-cutoff`.
 * Data: `unavailable`, `size-mismatch`, `digest-mismatch`, `bad-signature`.
 * Content: `bad-encoding`, `parse-*`, `tag-mismatch`, `invalid-player`, then `duplicate-content`.
 */
export type ItemRejectReason =
  | "unreadable"
  | "bad-tags"
  | "wrong-network"
  | "wrong-kind"
  | "wrong-day"
  | "too-large"
  | "unsupported-item"
  | "bad-pow"
  | "id-mismatch"
  | "pending"
  | "before-day"
  | "after-cutoff"
  | "unavailable"
  | "size-mismatch"
  | "digest-mismatch"
  | "bad-signature"
  | "bad-encoding"
  | `parse-${ReplayParseCode | LinkParseCode}`
  | "tag-mismatch"
  | "invalid-player"
  | "duplicate-content";

export type Check<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: ItemRejectReason; readonly detail: string };

export interface DayScope {
  readonly day: number;
  readonly network: Network;
  readonly kind: DepositKind;
  readonly powBits: number;
}

/** One gateway's view of one item. */
export interface Copy {
  readonly gateway: string;
  readonly item: ListedItem;
}

/** A copy whose listing passed: what is left to check needs the data. */
export interface Listed {
  readonly copy: Copy;
  readonly label: DepositLabel;
  readonly owner: Uint8Array;
  readonly signature: Uint8Array;
}

export const SECONDS_PER_DAY = 86_400;

export const pass = <T>(value: T): Check<T> => ({ ok: true, value });
export const reject = (reason: ItemRejectReason, detail = ""): Check<never> => ({ ok: false, reason, detail });

function signedBytes(item: ListedItem): { readonly owner: Uint8Array; readonly signature: Uint8Array } | null {
  if (item.anchor !== "" || item.recipient !== "") return null;
  const owner = base64UrlDecode(item.owner);
  const signature = base64UrlDecode(item.signature);
  if (!owner.ok || owner.value.length !== OWNER_BYTES || !signature.ok || signature.value.length !== SIGNATURE_BYTES) return null;
  return { owner: owner.value, signature: signature.value };
}

/** The cheap checks: tags, size, item shape, proof of work and id, from the listing alone. */
export function checkListing(copy: Copy, scope: DayScope): Check<Listed> {
  const { item } = copy;
  const read = readDepositTags(item.tags);
  if (!read.ok) return reject("bad-tags", read.error);
  const label = read.value;
  if (label.network !== scope.network) return reject("wrong-network", label.network);
  if (label.kind !== scope.kind) return reject("wrong-kind", label.kind);
  if (label.day !== scope.day) return reject("wrong-day", String(label.day));
  if (item.size > MAX_DATA_BYTES[label.kind]) return reject("too-large", String(item.size));
  const bytes = signedBytes(item);
  if (bytes === null) return reject("unsupported-item");
  const digest = fromHex(label.digest);
  if (!digest.ok || !hasPow(powSeed(digest.value, bytes.owner), label.nonce, scope.powBits)) return reject("bad-pow");
  if (itemIdOf(bytes.signature) !== item.id) return reject("id-mismatch");
  return pass({ copy, label, ...bytes });
}

/**
 * The item counts when a gateway places it in a block of the day: [day 00:00, next day 00:00) UTC.
 * The height kept is the latest of those blocks, so no gateway can move an item earlier. No gateway can
 * drop it alone either: one that places it elsewhere is reported as a `block` disagreement.
 */
export function checkWindow(copies: readonly Copy[], day: number): Check<number> {
  const start = day * SECONDS_PER_DAY;
  const cutoff = start + SECONDS_PER_DAY;
  const inDay = copies.flatMap(({ item }) => (item.block !== null && item.block.timestamp >= start && item.block.timestamp < cutoff ? [item.block.height] : []));
  if (inDay.length > 0) return pass(Math.max(...inDay));
  const { gateway, item } = copies[0]!;
  if (item.block === null) return reject("pending", gateway);
  return reject(item.block.timestamp < start ? "before-day" : "after-cutoff", gateway);
}

/** The data against the listing: size, digest tag, then the owner's signature over tags and data (E7). */
export async function checkData(listed: Listed, data: Uint8Array, subtle: ItemCrypto): Promise<Check<Uint8Array>> {
  if (data.length !== listed.copy.item.size) return reject("size-mismatch", String(data.length));
  if (toHex(sha256(data)) !== listed.label.digest) return reject("digest-mismatch");
  const fields = { owner: listed.owner, signature: listed.signature, tags: listed.copy.item.tags, data };
  return (await verifyItemSignature(fields, subtle)) ? pass(data) : reject("bad-signature");
}
