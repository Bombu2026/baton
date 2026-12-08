import { serializeLink, serializeReplay, sha256, toHex, utf8, type Replay, type WalletLink } from "@baton/engine";
import type { Tag } from "../src/avro-tags";
import { signDataItem, type Ed25519Signer, type SignedItem } from "../src/data-item";
import { depositTags, readDepositTags, TAG } from "../src/deposit-tags";
import type { BlockRef } from "../src/graphql";
import { findNonce, hasPow, powSeed } from "../src/pow";
import type { DaySource, ReadDayOptions } from "../src/day-source";
import type { DepositKind, Fetch, Network } from "../src/types";
import { DAY } from "../../verifier/test/fixtures";
import { newSigner } from "./keys";

export const LOW_BITS = 8;
export const SECONDS_PER_DAY = 86_400;
export const START = DAY * SECONDS_PER_DAY;
export const CUTOFF = START + SECONDS_PER_DAY;
export const GW_A = "https://gw-a.test";
export const GW_B = "https://gw-b.test";

/** A block inside the day, `offset` seconds after it opens. */
export const inDay = (height: number, offset = 3600): BlockRef => ({ height, timestamp: START + offset });

export interface ForgeOptions {
  readonly kind: DepositKind;
  readonly data: string | Uint8Array;
  readonly day?: number;
  readonly game?: string;
  readonly network?: Network;
  readonly signer?: Ed25519Signer;
  /** Changes the tags after they are computed and before they are signed: what a liar deposits. */
  readonly tweak?: (tags: readonly Tag[]) => readonly Tag[];
}

/** Any data, tagged with its real digest and a valid proof of work, then signed. */
export async function forgeItem(opts: ForgeOptions): Promise<SignedItem> {
  const signer = opts.signer ?? (await newSigner());
  const data = typeof opts.data === "string" ? utf8(opts.data) : opts.data;
  const digest = sha256(data);
  const nonce = findNonce(powSeed(digest, signer.publicKey), LOW_BITS)!;
  const game = opts.kind === "replay" ? (opts.game ?? "toy-taps") : null;
  const tags = depositTags({ network: opts.network ?? "devnet", kind: opts.kind, day: opts.day ?? DAY, game, digest: toHex(digest), nonce });
  return signDataItem({ tags: opts.tweak === undefined ? tags : opts.tweak(tags), data }, signer);
}

export const runItem = (replay: Replay, signer?: Ed25519Signer): Promise<SignedItem> =>
  forgeItem({ kind: "replay", data: serializeReplay(replay), day: replay.day, game: replay.game, ...(signer === undefined ? {} : { signer }) });

export const linkItem = (link: WalletLink): Promise<SignedItem> => forgeItem({ kind: "link", data: serializeLink(link), day: link.day });

export const setTag = (name: string, value: string) => (tags: readonly Tag[]): readonly Tag[] => tags.map((t) => (t.name === name ? { name, value } : t));

/** A nonce that misses the test difficulty for this content and owner. */
export function failingNonce(data: Uint8Array, owner: Uint8Array): number {
  const seed = powSeed(sha256(data), owner);
  for (let nonce = 0; ; nonce++) if (!hasPow(seed, nonce, LOW_BITS)) return nonce;
}

export const badPow = (data: string, signer: Ed25519Signer): ((tags: readonly Tag[]) => readonly Tag[]) =>
  setTag(TAG.nonce, String(failingNonce(utf8(data), signer.publicKey)));

/** Another real key for which the item's proof of work passes, or fails. A gateway that grinds keys could announce the first. */
export async function otherOwner(item: SignedItem, powPasses: boolean): Promise<Uint8Array> {
  const label = readDepositTags(item.tags);
  if (!label.ok) throw new Error("unreadable tags");
  for (;;) {
    const other = await newSigner();
    if (hasPow(powSeed(sha256(item.data), other.publicKey), label.value.nonce, LOW_BITS) === powPasses) return other.publicKey;
  }
}

export const options = (fetch: Fetch, extra: Partial<ReadDayOptions> = {}): ReadDayOptions => ({
  day: DAY,
  network: "devnet",
  gateways: [GW_A, GW_B],
  fetch,
  powBits: LOW_BITS,
  ...extra,
});

/** "accepted", a rejection reason, or "absent". `kind` picks one listing when an item came back under both. */
export function outcome(source: DaySource, id: string, kind?: DepositKind): string {
  const rejected = source.rejected.find((r) => r.id === id && (kind === undefined || r.kind === kind));
  if (rejected !== undefined) return rejected.reason;
  return source.replays.some((r) => r.id === id) || source.links.some((l) => l.id === id) ? "accepted" : "absent";
}

export const rawRequests = (requests: readonly string[]): string[] => requests.filter((r) => r.startsWith("GET "));
