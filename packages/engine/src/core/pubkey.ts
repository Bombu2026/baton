import { base58Decode, isBase58 } from "./base58";
import { err, ok, type Result } from "./result";

export type PubkeyError = "invalid-base58" | "invalid-length" | "off-curve" | "low-order";

export const PUBKEY_BYTES = 32;
const MIN_PUBKEY_CHARS = 32;
const MAX_PUBKEY_CHARS = 44;

// Ed25519 field arithmetic in BigInt. Outside the simulation, so exactness is all that matters.
const P = (1n << 255n) - 19n;
const Y_MASK = (1n << 255n) - 1n;

const mod = (a: bigint): bigint => {
  const r = a % P;
  return r < 0n ? r + P : r;
};

function powMod(base: bigint, exponent: bigint): bigint {
  let result = 1n;
  let b = mod(base);
  for (let e = exponent; e > 0n; e >>= 1n) {
    if ((e & 1n) === 1n) result = (result * b) % P;
    b = (b * b) % P;
  }
  return result;
}

const D = mod(-121665n * powMod(121666n, P - 2n));
const LEGENDRE_EXPONENT = (P - 1n) / 2n;
const COFACTOR_DOUBLINGS = 3;

function decodeY(bytes: Uint8Array): { readonly y: bigint; readonly sign: bigint } {
  let encoded = 0n;
  for (let i = PUBKEY_BYTES - 1; i >= 0; i--) encoded = (encoded << 8n) | BigInt(bytes[i]!);
  return { y: encoded & Y_MASK, sign: encoded >> 255n };
}

// x^2 = (y^2 - 1) / (d y^2 + 1), from -x^2 + y^2 = 1 + d x^2 y^2.
const xSquared = (y: bigint): bigint => {
  const y2 = (y * y) % P;
  return (mod(y2 - 1n) * powMod(mod(D * y2 + 1n), P - 2n)) % P;
};

// RFC 8032 section 5.1.3 decoding: canonical y, x^2 = (y^2 - 1) / (d y^2 + 1) must be a square,
// and x = 0 must not carry the sign bit.
export function isOnCurve(bytes: Uint8Array): boolean {
  if (bytes.length !== PUBKEY_BYTES) return false;
  const { y, sign } = decodeY(bytes);
  if (y >= P) return false;
  const x2 = xSquared(y);
  if (x2 === 0n) return sign === 0n;
  return powMod(x2, LEGENDRE_EXPONENT) === 1n;
}

// For a point on the curve: true when [8]P is the identity, i.e. P is one of the eight torsion
// points. Doubling needs only x^2: y(2P) = (y^2 + x^2) / (1 - d x^2 y^2), complete for ed25519.
export function isSmallOrder(bytes: Uint8Array): boolean {
  let { y } = decodeY(bytes);
  for (let i = 0; i < COFACTOR_DOUBLINGS; i++) {
    const x2 = xSquared(y);
    const y2 = (y * y) % P;
    y = (mod(y2 + x2) * powMod(mod(1n - D * x2 % P * y2), P - 2n)) % P;
  }
  return y === 1n;
}

export function parsePubkey(text: string): Result<Uint8Array, PubkeyError> {
  if (!isBase58(text)) return err("invalid-base58");
  if (text.length < MIN_PUBKEY_CHARS || text.length > MAX_PUBKEY_CHARS) return err("invalid-length");
  const decoded = base58Decode(text);
  if (!decoded.ok || decoded.value.length !== PUBKEY_BYTES) return err("invalid-length");
  if (!isOnCurve(decoded.value)) return err("off-curve");
  if (isSmallOrder(decoded.value)) return err("low-order");
  return ok(decoded.value);
}
