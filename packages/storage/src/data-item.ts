import { base64UrlEncode, concatBytes, fromHex, sha256, toHex, u32le, utf8 } from "@baton/engine";
import { encodeTags, tagProblem, type Tag } from "./avro-tags";
import { deepHash, type DigestCrypto } from "./deep-hash";

/**
 * ANS-104 signature type 4: Ed25519 the way Solana keys sign, which is what Turbo and turbo-sdk emit
 * for an Ed25519 key. The owner signs the ASCII hex of the deep hash, not its 48 bytes.
 */
export const SIGNATURE_TYPE = 4;
export const SIGNATURE_BYTES = 64;
export const OWNER_BYTES = 32;

export interface ItemContent {
  readonly tags: readonly Tag[];
  readonly data: Uint8Array;
}

/** Everything the signature covers, and the signature. Our items never carry a target or an anchor. */
export interface SignedFields extends ItemContent {
  readonly owner: Uint8Array;
  readonly signature: Uint8Array;
}

export interface SignedItem extends SignedFields {
  /** base64url(SHA-256(signature)), 43 characters. */
  readonly id: string;
  /** The binary data item, as POSTed to Turbo. */
  readonly bytes: Uint8Array;
}

export interface Ed25519Signer {
  readonly publicKey: Uint8Array;
  sign(message: Uint8Array): Promise<Uint8Array>;
}

export type ItemCrypto = Pick<SubtleCrypto, "digest" | "importKey" | "verify">;

const ED25519 = { name: "Ed25519" } as const;
const NO_FIELD = new Uint8Array(0);
const ABSENT = 0;
const U64_HIGH_WORD = new Uint8Array(4);
const FORMAT_VERSION = "1";

export function defaultSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (subtle === undefined) throw new Error("this environment has no Web Crypto");
  return subtle;
}

/** The bytes a type 4 owner signs: the lowercase hex text of the deep hash over the item's fields. */
export async function signatureMessage(owner: Uint8Array, content: ItemContent, subtle: DigestCrypto = defaultSubtle()): Promise<Uint8Array> {
  const chunks = [utf8("dataitem"), utf8(FORMAT_VERSION), utf8(String(SIGNATURE_TYPE)), owner, NO_FIELD, NO_FIELD, encodeTags(content.tags), content.data];
  return utf8(toHex(await deepHash(chunks, subtle)));
}

export const itemIdOf = (signature: Uint8Array): string => base64UrlEncode(sha256(signature));

const u64le = (n: number): Uint8Array => concatBytes(u32le(n), U64_HIGH_WORD);

// Type, signature, owner, absent target, absent anchor, tag count, tag bytes, tags, data.
function layout(fields: SignedFields): Uint8Array {
  const tagBytes = encodeTags(fields.tags);
  return concatBytes(
    Uint8Array.of(SIGNATURE_TYPE, 0),
    fields.signature,
    fields.owner,
    Uint8Array.of(ABSENT, ABSENT),
    u64le(fields.tags.length),
    u64le(tagBytes.length),
    tagBytes,
    fields.data,
  );
}

export async function signDataItem(content: ItemContent, signer: Ed25519Signer, subtle: DigestCrypto = defaultSubtle()): Promise<SignedItem> {
  const problem = tagProblem(content.tags);
  if (problem !== null) throw new RangeError(`signDataItem: the tags break ANS-104 (${problem})`);
  const owner = signer.publicKey;
  if (owner.length !== OWNER_BYTES) throw new RangeError("signDataItem: the public key must be 32 bytes");
  const signature = await signer.sign(await signatureMessage(owner, content, subtle));
  if (signature.length !== SIGNATURE_BYTES) throw new RangeError("signDataItem: the signature must be 64 bytes");
  const fields: SignedFields = { owner, signature, tags: content.tags, data: content.data };
  return Object.freeze({ ...fields, id: itemIdOf(signature), bytes: layout(fields) });
}

/**
 * True when `signature` is the owner's over these tags and data. Any failure is false, so a key
 * off the curve is a bad signature: check `ed25519Ready` once to tell a platform without Ed25519.
 */
export async function verifyItemSignature(fields: SignedFields, subtle: ItemCrypto = defaultSubtle()): Promise<boolean> {
  if (fields.owner.length !== OWNER_BYTES || fields.signature.length !== SIGNATURE_BYTES) return false;
  if (tagProblem(fields.tags) !== null) return false;
  try {
    const message = await signatureMessage(fields.owner, fields, subtle);
    const key = await subtle.importKey("raw", new Uint8Array(fields.owner), ED25519, false, ["verify"]);
    return await subtle.verify(ED25519, key, new Uint8Array(fields.signature), new Uint8Array(message));
  } catch {
    return false;
  }
}

export function webCryptoSigner(privateKey: CryptoKey, publicKey: Uint8Array, subtle: Pick<SubtleCrypto, "sign"> = defaultSubtle()): Ed25519Signer {
  return {
    publicKey,
    sign: async (message) => new Uint8Array(await subtle.sign(ED25519, privateKey, new Uint8Array(message))),
  };
}

function constant(hex: string): Uint8Array {
  const bytes = fromHex(hex);
  if (!bytes.ok) throw new Error(`bad constant ${hex}`);
  return bytes.value;
}

// RFC 8032 section 7.1, test 1: a public key and its signature of the empty message.
const RFC8032_PUBLIC = constant("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
const RFC8032_SIGNATURE = constant(
  "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b",
);

/** True when this Web Crypto verifies Ed25519. Without it no item can be checked here. */
export async function ed25519Ready(subtle: Pick<SubtleCrypto, "importKey" | "verify"> | undefined = globalThis.crypto?.subtle): Promise<boolean> {
  if (subtle === undefined) return false;
  try {
    const key = await subtle.importKey("raw", new Uint8Array(RFC8032_PUBLIC), ED25519, false, ["verify"]);
    return await subtle.verify(ED25519, key, new Uint8Array(RFC8032_SIGNATURE), new Uint8Array(0));
  } catch {
    return false;
  }
}
