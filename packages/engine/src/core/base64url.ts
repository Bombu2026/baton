import { err, ok, type Result } from "./result";

export type Base64UrlError = "invalid-char" | "invalid-length" | "non-canonical";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const LOOKUP: readonly number[] = Array.from({ length: 128 }, (_, code) =>
  ALPHABET.indexOf(String.fromCharCode(code)),
);

export function base64UrlEncode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const chunk = (b0 << 16) | (b1 << 8) | b2;
    const chars = Math.min(4, bytes.length - i + 1);
    for (let k = 0; k < chars; k++) out += ALPHABET[(chunk >>> (18 - 6 * k)) & 63]!;
  }
  return out;
}

function sextet(text: string, index: number): number {
  const code = text.charCodeAt(index);
  return code < 128 ? LOOKUP[code]! : -1;
}

export function base64UrlDecode(text: string): Result<Uint8Array, Base64UrlError> {
  for (let i = 0; i < text.length; i++) {
    if (sextet(text, i) < 0) return err("invalid-char");
  }
  const tail = text.length % 4;
  if (tail === 1) return err("invalid-length");
  const out = new Uint8Array(Math.floor(text.length / 4) * 3 + (tail === 0 ? 0 : tail - 1));
  let bits = 0;
  let buffer = 0;
  let pos = 0;
  for (let i = 0; i < text.length; i++) {
    buffer = ((buffer << 6) | sextet(text, i)) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[pos++] = (buffer >>> bits) & 255;
    }
  }
  if ((buffer & ((1 << bits) - 1)) !== 0) return err("non-canonical");
  return ok(out);
}
