import { err, ok, type Result } from "@baton/engine";

export type CompactU16Error = "truncated" | "alias" | "too-long" | "overflow";
export type CompactU16 = { readonly value: number; readonly size: number };

const MAX_U16 = 0xffff;
const MAX_ENCODING_LENGTH = 3;

export function encodeCompactU16(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > MAX_U16) {
    throw new RangeError(`compact-u16: ${value} is not a u16`);
  }
  const out: number[] = [];
  let rest = value;
  while (rest >= 0x80) {
    out.push((rest & 0x7f) | 0x80);
    rest >>>= 7;
  }
  out.push(rest);
  return new Uint8Array(out);
}

// Same rules as solana-short-vec `visit_byte`: no zero continuation byte, three bytes at most,
// the third byte ends the encoding, and the value fits in a u16.
export function decodeCompactU16(bytes: Uint8Array, offset: number): Result<CompactU16, CompactU16Error> {
  let value = 0;
  for (let n = 0; n < MAX_ENCODING_LENGTH; n++) {
    const byte = bytes[offset + n];
    if (byte === undefined) return err("truncated");
    if (byte === 0 && n !== 0) return err("alias");
    const done = (byte & 0x80) === 0;
    if (n === MAX_ENCODING_LENGTH - 1 && !done) return err("too-long");
    value |= (byte & 0x7f) << (7 * n);
    if (value > MAX_U16) return err("overflow");
    if (done) return ok({ value, size: n + 1 });
  }
  return err("too-long");
}
