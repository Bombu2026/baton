import { concatBytes, sha256, u32le, utf8 } from "@baton/engine";

/**
 * Anti-spam proof of work, counted as NIP-13 counts it: leading zero bits of a SHA-256.
 * The seed binds the SHA-256 of the item's data and the item's owner key, so the same run reposted
 * under a fresh key needs fresh work. 18 bits: about 260k attempts on average, 0.15 s at 1.8M
 * hashes/s (Bun on an Apple M-series), a few times longer on a phone. The phone figure is not measured.
 */
export const POW_BITS = 18;
export const MAX_NONCE = 0xffffffff;

const POW_TAG = utf8("baton/pow/v1");
const HASH_BYTES = 32;
const BYTE_BITS = 8;
const CLZ32_BYTE_OFFSET = 24;

const isU32 = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= MAX_NONCE;

/** SHA-256("baton/pow/v1" || SHA-256 of the data || owner public key). Computed once per item. */
export function powSeed(digest: Uint8Array, owner: Uint8Array): Uint8Array {
  if (digest.length !== HASH_BYTES || owner.length !== HASH_BYTES) throw new RangeError("powSeed: digest and owner must be 32 bytes");
  return sha256(concatBytes(POW_TAG, digest, owner));
}

/** One attempt: SHA-256(seed || nonce as u32 little-endian), 36 bytes, a single block. */
export function powHash(seed: Uint8Array, nonce: number): Uint8Array {
  if (!isU32(nonce)) throw new RangeError(`powHash: nonce ${nonce} is not a u32`);
  return sha256(concatBytes(seed, u32le(nonce)));
}

export function leadingZeroBits(bytes: Uint8Array): number {
  let zeros = 0;
  for (const byte of bytes) {
    if (byte !== 0) return zeros + Math.clz32(byte) - CLZ32_BYTE_OFFSET;
    zeros += BYTE_BITS;
  }
  return zeros;
}

export function hasPow(seed: Uint8Array, nonce: number, bits: number): boolean {
  return isU32(nonce) && leadingZeroBits(powHash(seed, nonce)) >= bits;
}

/** The first nonce in [from, from + count) that meets `bits`, or null. Call it in slices to keep a page responsive. */
export function findNonce(seed: Uint8Array, bits: number, from = 0, count = MAX_NONCE + 1): number | null {
  const end = Math.min(from + count, MAX_NONCE + 1);
  for (let nonce = from; nonce < end; nonce++) {
    if (leadingZeroBits(powHash(seed, nonce)) >= bits) return nonce;
  }
  return null;
}
