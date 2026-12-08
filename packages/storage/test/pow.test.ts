import { describe, expect, test } from "bun:test";
import { sha256, toHex, utf8 } from "@baton/engine";
import { findNonce, hasPow, leadingZeroBits, MAX_NONCE, POW_BITS, powHash, powSeed } from "../src/pow";

// Pinned once: changing the preimage, the nonce width or the byte order must break these.
const DIGEST = sha256(utf8("baton pow vector"));
const OWNER = sha256(utf8("baton pow owner"));
const SEED = powSeed(DIGEST, OWNER);

describe("powSeed and powHash", () => {
  test("the seed is SHA-256 of 'baton/pow/v1', the content digest and the item owner", () => {
    expect(toHex(SEED)).toBe("0518a781ffa8dcb267b89510ddb169a10d0d8679909fcba7f5fb73e912963c23");
  });

  test("each attempt is SHA-256 of the seed and the nonce as u32 little-endian", () => {
    expect(toHex(powHash(SEED, 0))).toBe("d5813f9a66083b7f83d2bc5b64cf3e5bc101da28dac43b7a7894d2575c44aa95");
    expect(toHex(powHash(SEED, MAX_NONCE))).toBe("825940102745e884bffa8df54aa56ca36dc8242de32850c69a37d21be6e1493c");
  });

  test("the same content under another owner needs its own work", () => {
    expect(toHex(powSeed(DIGEST, sha256(utf8("another owner"))))).not.toBe(toHex(SEED));
  });

  test("refuses a nonce outside u32, and seeds of the wrong size", () => {
    expect(() => powHash(SEED, -1)).toThrow(RangeError);
    expect(() => powHash(SEED, MAX_NONCE + 1)).toThrow(RangeError);
    expect(() => powHash(SEED, 1.5)).toThrow(RangeError);
    expect(() => powSeed(DIGEST.subarray(1), OWNER)).toThrow(RangeError);
    expect(() => powSeed(DIGEST, OWNER.subarray(1))).toThrow(RangeError);
  });
});

describe("leadingZeroBits", () => {
  test("counts from the most significant bit of the first byte, as NIP-13 does", () => {
    expect(leadingZeroBits(Uint8Array.of(0xff))).toBe(0);
    expect(leadingZeroBits(Uint8Array.of(0x0f, 0xff))).toBe(4);
    expect(leadingZeroBits(Uint8Array.of(0x00, 0x00, 0x80))).toBe(16);
    expect(leadingZeroBits(Uint8Array.of(0x00, 0x01))).toBe(15);
    expect(leadingZeroBits(new Uint8Array(32))).toBe(256);
  });
});

describe("findNonce and hasPow", () => {
  test("find the first nonce that meets the difficulty", () => {
    expect(findNonce(SEED, 8)).toBe(88);
    expect(findNonce(SEED, 12)).toBe(364);
    expect(hasPow(SEED, 88, 8)).toBe(true);
    expect(hasPow(SEED, 87, 8)).toBe(false);
    expect(hasPow(SEED, 364, 12)).toBe(true);
  });

  test("a nonce for a lower difficulty does not meet a higher one", () => {
    expect(hasPow(SEED, 88, 12)).toBe(false);
  });

  test("searches only the range it is given, so a page can stay responsive", () => {
    expect(findNonce(SEED, 8, 0, 88)).toBeNull();
    expect(findNonce(SEED, 8, 88, 1)).toBe(88);
  });

  test("hasPow is false for a nonce outside u32 instead of throwing", () => {
    expect(hasPow(SEED, -1, 0)).toBe(false);
    expect(hasPow(SEED, Number.NaN, 0)).toBe(false);
  });

  test("the production difficulty is 18 bits", () => {
    expect(POW_BITS).toBe(18);
  });
});
