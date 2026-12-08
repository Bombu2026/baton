import { err, ok, type Result } from "./result";

export type Base58Error = "invalid-char";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE = 58;
const LOOKUP: readonly number[] = Array.from({ length: 128 }, (_, code) =>
  ALPHABET.indexOf(String.fromCharCode(code)),
);

function digitOf(text: string, index: number): number {
  const code = text.charCodeAt(index);
  return code < 128 ? LOOKUP[code]! : -1;
}

export function isBase58(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (digitOf(text, i) < 0) return false;
  }
  return true;
}

export function base58Encode(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits: number[] = [];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i]!;
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j]! << 8;
      digits[j] = carry % BASE;
      carry = (carry / BASE) | 0;
    }
    for (; carry > 0; carry = (carry / BASE) | 0) digits.push(carry % BASE);
  }
  let out = ALPHABET[0]!.repeat(zeros);
  for (let j = digits.length - 1; j >= 0; j--) out += ALPHABET[digits[j]!]!;
  return out;
}

export function base58Decode(text: string): Result<Uint8Array, Base58Error> {
  if (!isBase58(text)) return err("invalid-char");
  let zeros = 0;
  while (zeros < text.length && text[zeros] === ALPHABET[0]) zeros++;
  const bytes: number[] = [];
  for (let i = zeros; i < text.length; i++) {
    let carry = digitOf(text, i);
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j]! * BASE;
      bytes[j] = carry & 255;
      carry >>>= 8;
    }
    for (; carry > 0; carry >>>= 8) bytes.push(carry & 255);
  }
  const out = new Uint8Array(zeros + bytes.length);
  for (let j = 0; j < bytes.length; j++) out[out.length - 1 - j] = bytes[j]!;
  return ok(out);
}
