import { describe, expect, test } from "bun:test";
import { concatBytes, fromHex, toHex, u32le, utf8 } from "../src/core/bytes";
import { base64UrlDecode, base64UrlEncode } from "../src/core/base64url";
import { lcgBytes, unwrap, unwrapErr } from "./helpers";

describe("hex", () => {
  test("encodes bytes as lowercase hex", () => {
    expect(toHex(new Uint8Array([0, 1, 255, 16]))).toBe("0001ff10");
    expect(toHex(new Uint8Array([]))).toBe("");
  });

  test("decodes lower and upper case hex", () => {
    expect([...unwrap(fromHex("0001ff10"))]).toEqual([0, 1, 255, 16]);
    expect([...unwrap(fromHex("ABcd"))]).toEqual([0xab, 0xcd]);
    expect(unwrap(fromHex("")).length).toBe(0);
  });

  test("rejects odd length and non-hex characters", () => {
    expect(unwrapErr(fromHex("abc"))).toBe("odd-length");
    expect(unwrapErr(fromHex("zz"))).toBe("invalid-char");
    expect(unwrapErr(fromHex("0g"))).toBe("invalid-char");
  });

  test("round-trips random bytes", () => {
    const bytes = lcgBytes(7, 257);
    expect(unwrap(fromHex(toHex(bytes)))).toEqual(bytes);
  });
});

describe("utf8, concat and u32le", () => {
  test("encodes text as UTF-8", () => {
    expect([...utf8("é")]).toEqual([0xc3, 0xa9]);
    expect([...utf8("ab")]).toEqual([0x61, 0x62]);
  });

  test("concatenates byte arrays without touching inputs", () => {
    const a = new Uint8Array([1, 2]);
    const b = new Uint8Array([3]);
    expect([...concatBytes(a, b, new Uint8Array([]))]).toEqual([1, 2, 3]);
    expect([...a]).toEqual([1, 2]);
  });

  test("writes u32 little-endian", () => {
    expect([...u32le(0x01020304)]).toEqual([4, 3, 2, 1]);
    expect([...u32le(0xffffffff)]).toEqual([255, 255, 255, 255]);
    expect([...u32le(0)]).toEqual([0, 0, 0, 0]);
  });

  test("u32le refuses values outside u32", () => {
    expect(() => u32le(-1)).toThrow(RangeError);
    expect(() => u32le(0x100000000)).toThrow(RangeError);
    expect(() => u32le(1.5)).toThrow(RangeError);
  });
});

describe("base64url", () => {
  const vectors: readonly (readonly [string, string])[] = [
    ["", ""],
    ["f", "Zg"],
    ["fo", "Zm8"],
    ["foo", "Zm9v"],
    ["foob", "Zm9vYg"],
    ["fooba", "Zm9vYmE"],
    ["foobar", "Zm9vYmFy"],
  ];

  test("matches RFC 4648 vectors without padding", () => {
    for (const [plain, encoded] of vectors) {
      expect(base64UrlEncode(utf8(plain))).toBe(encoded);
      expect(unwrap(base64UrlDecode(encoded))).toEqual(utf8(plain));
    }
  });

  test("uses the URL-safe alphabet", () => {
    expect(base64UrlEncode(new Uint8Array([0xfb, 0xff]))).toBe("-_8");
    expect([...unwrap(base64UrlDecode("-_8"))]).toEqual([0xfb, 0xff]);
  });

  test("agrees with the platform encoder on random data", () => {
    for (let len = 0; len < 70; len++) {
      const bytes = lcgBytes(len + 1, len);
      const expected = Buffer.from(bytes).toString("base64url");
      expect(base64UrlEncode(bytes)).toBe(expected);
      expect(unwrap(base64UrlDecode(expected))).toEqual(bytes);
    }
  });

  test("rejects padding, foreign characters, bad length and dirty trailing bits", () => {
    expect(unwrapErr(base64UrlDecode("Zg=="))).toBe("invalid-char");
    expect(unwrapErr(base64UrlDecode("+/"))).toBe("invalid-char");
    expect(unwrapErr(base64UrlDecode("Zm9 v"))).toBe("invalid-char");
    expect(unwrapErr(base64UrlDecode("Z"))).toBe("invalid-length");
    expect(unwrapErr(base64UrlDecode("Zm9vY"))).toBe("invalid-length");
    expect(unwrapErr(base64UrlDecode("Zh"))).toBe("non-canonical");
    expect(unwrapErr(base64UrlDecode("Zm9"))).toBe("non-canonical");
  });
});
