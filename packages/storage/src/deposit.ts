import { serializeLink, serializeReplay, sha256, toHex, utf8, type Replay, type WalletLink } from "@baton/engine";
import { defaultSubtle, signDataItem, type Ed25519Signer, type SignedItem } from "./data-item";
import type { DigestCrypto } from "./deep-hash";
import { depositTags, MAX_DATA_BYTES } from "./deposit-tags";
import { findNonce, POW_BITS, powSeed } from "./pow";
import { isNetwork, type Network } from "./types";

export type DepositContent = { readonly kind: "replay"; readonly replay: Replay } | { readonly kind: "link"; readonly link: WalletLink };

export interface DepositOptions {
  readonly network: Network;
  /** Any Ed25519 key: a key made for this deposit, or the guest key. It owns the item, nothing more. */
  readonly signer: Ed25519Signer;
  /** Defaults to `POW_BITS`. Lower only in tests: the verifier asks for `POW_BITS`. */
  readonly powBits?: number;
  readonly subtle?: DigestCrypto;
}

function describe(content: DepositContent): { readonly text: string; readonly day: number; readonly game: string | null } {
  return content.kind === "replay"
    ? { text: serializeReplay(content.replay), day: content.replay.day, game: content.replay.game }
    : { text: serializeLink(content.link), day: content.link.day, game: null };
}

/** The signed data item for a run or a link: canonical text, project tags, proof of work. Nothing is sent. */
export async function buildDeposit(content: DepositContent, opts: DepositOptions): Promise<SignedItem> {
  if (!isNetwork(opts.network)) throw new RangeError(`buildDeposit: unknown network ${String(opts.network)}`);
  const { text, day, game } = describe(content);
  const data = utf8(text);
  const limit = MAX_DATA_BYTES[content.kind];
  if (data.length > limit) throw new RangeError(`buildDeposit: ${data.length} bytes is over the ${limit}-byte limit of a ${content.kind}`);
  const digest = sha256(data);
  const nonce = findNonce(powSeed(digest, opts.signer.publicKey), opts.powBits ?? POW_BITS);
  if (nonce === null) throw new Error("buildDeposit: no nonce meets the difficulty");
  const tags = depositTags({ network: opts.network, kind: content.kind, day, game, digest: toHex(digest), nonce });
  return signDataItem({ tags, data }, opts.signer, opts.subtle ?? defaultSubtle());
}
