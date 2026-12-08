import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { sha256 } from "../src/core/sha256";
import { toHex, utf8 } from "../src/core/bytes";
import { lcgBytes } from "./helpers";

const NIST_VECTORS: readonly (readonly [string, string])[] = [
  ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
  ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
  [
    "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
    "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
  ],
  [
    "abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu",
    "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1",
  ],
];

describe("sha256", () => {
  test("matches the NIST FIPS 180-2 vectors", () => {
    for (const [message, digest] of NIST_VECTORS) {
      expect(toHex(sha256(utf8(message)))).toBe(digest);
    }
  });

  test("hashes one million 'a' (NIST long message)", () => {
    const message = new Uint8Array(1_000_000).fill(0x61);
    expect(toHex(sha256(message))).toBe(
      "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0",
    );
  });

  test("agrees with node:crypto across every padding boundary", () => {
    for (let len = 0; len <= 200; len++) {
      const bytes = lcgBytes(len * 31 + 5, len);
      const expected = createHash("sha256").update(bytes).digest("hex");
      expect(toHex(sha256(bytes))).toBe(expected);
    }
  });

  test("returns 32 bytes and leaves its input untouched", () => {
    const input = lcgBytes(3, 64);
    const copy = input.slice();
    const digest = sha256(input);
    expect(digest.length).toBe(32);
    expect(input).toEqual(copy);
  });
});
