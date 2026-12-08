import { describe, expect, test } from "bun:test";
import { createHash, generateKeyPairSync } from "node:crypto";
import { base58Decode, base58Encode } from "../src/core/base58";
import { isOnCurve, parsePubkey } from "../src/core/pubkey";
import { fromHex, toHex, utf8 } from "../src/core/bytes";
import { bytesFromBigIntLe, FIELD_PRIME, refDecodePoint } from "./reference/ed25519-ref";
import { lcgBytes, unwrap, unwrapErr } from "./helpers";

const MINT = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";

const nodeKey = (): Uint8Array => {
  const jwk = generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" });
  return new Uint8Array(Buffer.from(String(jwk.x), "base64url"));
};

const hashBytes = (text: string): Uint8Array =>
  new Uint8Array(createHash("sha256").update(text).digest());

// The eight encodings of the torsion points E[8], as listed in libsodium's blocklist.
const SMALL_ORDER_POINTS = [
  "0100000000000000000000000000000000000000000000000000000000000000",
  "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
  "0000000000000000000000000000000000000000000000000000000000000000",
  "0000000000000000000000000000000000000000000000000000000000000080",
  "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a",
  "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa",
  "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05",
  "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85",
] as const;

// Oracle: [8]P by the complete twisted Edwards addition law on full affine coordinates.
function refIsSmallOrder(bytes: Uint8Array): boolean {
  const point = refDecodePoint(bytes);
  if (point === null) return false;
  const p = FIELD_PRIME;
  const mod = (a: bigint): bigint => ((a % p) + p) % p;
  const inv = (a: bigint): bigint => {
    let result = 1n;
    let base = mod(a);
    for (let e = p - 2n; e > 0n; e >>= 1n) {
      if (e & 1n) result = (result * base) % p;
      base = (base * base) % p;
    }
    return result;
  };
  const d = mod(-121665n * inv(121666n));
  let { x, y } = point;
  for (let i = 0; i < 3; i++) {
    const t = mod(d * x * x * y * y);
    [x, y] = [mod(2n * x * y * inv(1n + t)), mod((y * y + x * x) * inv(1n - t))];
  }
  return x === 0n && y === 1n;
}

describe("base58", () => {
  test("matches the published Bitcoin-alphabet vectors", () => {
    expect(base58Encode(utf8("Hello World!"))).toBe("2NEpo7TZRRrLZSi2U");
    expect(base58Encode(utf8("The quick brown fox jumps over the lazy dog."))).toBe(
      "USm3fpXnKG5EUBx2ndxBDMPVciP5hGey2Jh4NDv6gmeo1LkMeiKrLJUUBk6Z",
    );
    expect(base58Encode(unwrap(fromHex("0000287fb4cd")))).toBe("11233QC4");
    expect(toHex(unwrap(base58Decode("11233QC4")))).toBe("0000287fb4cd");
  });

  test("maps leading zero bytes to leading '1'", () => {
    expect(base58Encode(new Uint8Array([]))).toBe("");
    expect(base58Encode(new Uint8Array([0]))).toBe("1");
    expect(base58Encode(new Uint8Array([0, 0, 0]))).toBe("111");
    expect(unwrap(base58Decode(SYSTEM_PROGRAM))).toEqual(new Uint8Array(32));
    expect(unwrap(base58Decode("")).length).toBe(0);
  });

  test("decodes the SPL Token program id", () => {
    expect(toHex(unwrap(base58Decode("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")))).toBe(
      "06ddf6e1d765a193d9cbe146ceeb79ac1cb485ed5f5b37913a8cf5857eff00a9",
    );
  });

  test("round-trips random byte strings with leading zeros", () => {
    for (let len = 0; len < 80; len++) {
      const bytes = lcgBytes(len + 11, len);
      if (len > 3) bytes.fill(0, 0, len % 4);
      expect(unwrap(base58Decode(base58Encode(bytes)))).toEqual(bytes);
    }
  });

  test("rejects characters outside the alphabet", () => {
    for (const bad of ["0", "O", "I", "l", "+", "abc ", "é"]) {
      expect(unwrapErr(base58Decode(bad))).toBe("invalid-char");
    }
  });
});

describe("ed25519 curve membership", () => {
  test("agrees with the RFC 8032 decoder on 600 random encodings", () => {
    let onCurve = 0;
    for (let i = 0; i < 600; i++) {
      const bytes = hashBytes(`baton/curve/${i}`);
      const expected = refDecodePoint(bytes) !== null;
      expect(isOnCurve(bytes)).toBe(expected);
      if (expected) onCurve++;
    }
    expect(onCurve).toBeGreaterThan(200);
    expect(onCurve).toBeLessThan(400);
  });

  test("accepts every key produced by node:crypto", () => {
    for (let i = 0; i < 25; i++) expect(isOnCurve(nodeKey())).toBe(true);
  });

  test("rejects non-canonical y and the negative zero x", () => {
    expect(isOnCurve(bytesFromBigIntLe(FIELD_PRIME))).toBe(false);
    expect(isOnCurve(bytesFromBigIntLe(FIELD_PRIME + 1n))).toBe(false);
    const identity = bytesFromBigIntLe(1n);
    expect(isOnCurve(identity)).toBe(true);
    const signedIdentity = identity.slice();
    signedIdentity[31] = 0x80;
    expect(isOnCurve(signedIdentity)).toBe(false);
  });

  test("refuses inputs that are not 32 bytes", () => {
    expect(isOnCurve(new Uint8Array(31))).toBe(false);
  });
});

describe("parsePubkey", () => {
  test("accepts the $BATON mint, which lies on the curve", () => {
    const bytes = unwrap(parsePubkey(MINT));
    expect(bytes.length).toBe(32);
    expect(refDecodePoint(bytes)).not.toBeNull();
    expect(base58Encode(bytes)).toBe(MINT);
  });

  test("rejects the System Program id: on the curve, but of order 4", () => {
    expect(refDecodePoint(new Uint8Array(32))).not.toBeNull();
    expect(refIsSmallOrder(new Uint8Array(32))).toBe(true);
    expect(unwrapErr(parsePubkey(SYSTEM_PROGRAM))).toBe("low-order");
  });

  test("rejects all eight points of small order, which no wallet can spend from", () => {
    for (const hex of SMALL_ORDER_POINTS) {
      const bytes = unwrap(fromHex(hex));
      expect(refIsSmallOrder(bytes)).toBe(true);
      expect(isOnCurve(bytes)).toBe(true);
      expect(unwrapErr(parsePubkey(base58Encode(bytes)))).toBe("low-order");
    }
  });

  test("agrees with a full-coordinate [8]P oracle on 300 random points", () => {
    let checked = 0;
    for (let i = 0; checked < 300; i++) {
      const bytes = hashBytes(`baton/order/${i}`);
      if (refDecodePoint(bytes) === null) continue;
      checked++;
      expect(refIsSmallOrder(bytes)).toBe(false);
      expect(unwrap(parsePubkey(base58Encode(bytes)))).toEqual(bytes);
    }
  });

  test("accepts real wallet keys", () => {
    for (let i = 0; i < 10; i++) {
      const key = nodeKey();
      expect(unwrap(parsePubkey(base58Encode(key)))).toEqual(key);
    }
  });

  test("rejects an off-curve address such as a PDA", () => {
    let i = 0;
    while (refDecodePoint(hashBytes(`baton/pda/${i}`)) !== null) i++;
    const offCurve = base58Encode(hashBytes(`baton/pda/${i}`));
    expect(unwrapErr(parsePubkey(offCurve))).toBe("off-curve");
  });

  test("rejects bad characters, wrong lengths and padding", () => {
    expect(unwrapErr(parsePubkey("0" + MINT.slice(1)))).toBe("invalid-base58");
    expect(unwrapErr(parsePubkey(` ${MINT}`))).toBe("invalid-base58");
    expect(unwrapErr(parsePubkey(""))).toBe("invalid-length");
    expect(unwrapErr(parsePubkey("1".repeat(31)))).toBe("invalid-length");
    expect(unwrapErr(parsePubkey("1".repeat(33)))).toBe("invalid-length");
    expect(unwrapErr(parsePubkey("z".repeat(45)))).toBe("invalid-length");
    expect(unwrapErr(parsePubkey(base58Encode(new Uint8Array(33).fill(7))))).toBe("invalid-length");
    expect(unwrapErr(parsePubkey(base58Encode(new Uint8Array(31).fill(7))))).toBe("invalid-length");
  });
});
