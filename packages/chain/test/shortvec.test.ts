import { describe, expect, test } from "bun:test";
import { toHex } from "@baton/engine";
import { decodeCompactU16, encodeCompactU16 } from "../src/shortvec";
import { hexBytes, vectors } from "./vectors";

describe("compact-u16", () => {
  test("encodes every value like solana-short-vec", () => {
    for (const { value, bytes } of vectors.shortvec.encodings) {
      expect(toHex(encodeCompactU16(value))).toBe(bytes);
    }
  });

  test("decodes, or rejects, every encoding like decode_shortu16_len", () => {
    for (const { bytes, decoded } of vectors.shortvec.decodes) {
      const result = decodeCompactU16(hexBytes(bytes), 0);
      if (decoded === null) {
        expect(result.ok).toBe(false);
      } else {
        expect(result).toEqual({ ok: true, value: { value: decoded[0], size: decoded[1] } });
      }
    }
  });

  test("decodes at an offset", () => {
    expect(decodeCompactU16(new Uint8Array([9, 9, 0x80, 0x01]), 2)).toEqual({ ok: true, value: { value: 128, size: 2 } });
  });

  test("refuses to encode a value outside u16", () => {
    expect(() => encodeCompactU16(65536)).toThrow(RangeError);
    expect(() => encodeCompactU16(-1)).toThrow(RangeError);
    expect(() => encodeCompactU16(1.5)).toThrow(RangeError);
  });
});
