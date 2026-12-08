import { base58Decode, base58Encode, concatBytes, err, isBase58, ok, sha256, utf8, type Result } from "@baton/engine";
import abi from "../../../programs/baton_pot/abi.json";

// A Solana address: exactly 32 bytes. Treated as immutable: no function here writes into one.
export type Address = Uint8Array;
export type AddressError = "invalid-base58" | "invalid-length";
export type PdaError = "max-seed-length-exceeded" | "invalid-seeds";
export type ProgramAddress = { readonly address: Address; readonly bump: number };

export const ADDRESS_BYTES = 32;
export const MAX_SEEDS = 16;
export const MAX_SEED_BYTES = 32;
const MAX_BASE58_CHARS = 44;
const PDA_MARKER = utf8("ProgramDerivedAddress");

export function parseAddress(text: string): Result<Address, AddressError> {
  if (!isBase58(text)) return err("invalid-base58");
  if (text.length === 0 || text.length > MAX_BASE58_CHARS) return err("invalid-length");
  const decoded = base58Decode(text);
  if (!decoded.ok || decoded.value.length !== ADDRESS_BYTES) return err("invalid-length");
  return ok(decoded.value);
}

// For constants and already validated input: throws on anything that is not an address.
export function addressFromBase58(text: string): Address {
  const parsed = parseAddress(text);
  if (!parsed.ok) throw new TypeError(`not a Solana address (${parsed.error})`);
  return parsed.value;
}

export function addressToBase58(address: Address): string {
  if (address.length !== ADDRESS_BYTES) throw new TypeError(`address of ${address.length} bytes`);
  return base58Encode(address);
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export const addressEquals: (a: Address, b: Address) => boolean = bytesEqual;

// Field arithmetic of curve25519, in BigInt. Only public data goes through it.
const P = (1n << 255n) - 19n;
const Y_MASK = (1n << 255n) - 1n;
const LEGENDRE_EXPONENT = (P - 1n) / 2n;

function powMod(base: bigint, exponent: bigint): bigint {
  let result = 1n;
  let b = base % P;
  for (let e = exponent; e > 0n; e >>= 1n) {
    if ((e & 1n) === 1n) result = (result * b) % P;
    b = (b * b) % P;
  }
  return result;
}

// Same semantics as solana-address `bytes_are_curve_point` (solana-ed25519 0.3.0,
// `CompressedEdwardsY::is_valid_vartime`, equal to curve25519-dalek `decompress().is_some()`):
// - bit 255, the sign of x, is dropped and never checked, so x = 0 with the sign set passes;
// - y is taken modulo p, so a non-canonical y >= p passes like y - p;
// - the point passes when (y^2 - 1)(d y^2 + 1) is a square or zero;
// - no torsion check: the eight small-order points count as on the curve.
// The strict `isOnCurve` of packages/engine (RFC 8032 decoding) rejects some of these encodings.
export function isOnSolanaCurve(bytes: Uint8Array): boolean {
  if (bytes.length !== ADDRESS_BYTES) return false;
  let encoded = 0n;
  for (let i = ADDRESS_BYTES - 1; i >= 0; i--) encoded = (encoded << 8n) | BigInt(bytes[i]!);
  const y = (encoded & Y_MASK) % P;
  const u = (y * y + P - 1n) % P;
  // 121666 (y^2 - 1)(d y^2 + 1) = u - 121665 u^2 with d = -121665/121666, and 121666 is a square.
  const w = (u + P - ((121665n * u) % P) * u % P) % P;
  return w === 0n || powMod(w, LEGENDRE_EXPONENT) === 1n;
}

export function createProgramAddress(seeds: readonly Uint8Array[], programId: Address): Result<Address, PdaError> {
  if (seeds.length > MAX_SEEDS) return err("max-seed-length-exceeded");
  if (seeds.some((seed) => seed.length > MAX_SEED_BYTES)) return err("max-seed-length-exceeded");
  const hash = sha256(concatBytes(...seeds, programId, PDA_MARKER));
  if (isOnSolanaCurve(hash)) return err("invalid-seeds");
  return ok(hash);
}

// Bumps from 255 down to 1, like solana-address `try_find_program_address`. Throws where Rust
// returns None: sixteen seeds or more, a seed over 32 bytes, or no bump off the curve.
export function findProgramAddress(seeds: readonly Uint8Array[], programId: Address): ProgramAddress {
  if (seeds.length >= MAX_SEEDS) throw new RangeError("findProgramAddress: at most 15 seeds");
  for (let bump = 255; bump >= 1; bump--) {
    const result = createProgramAddress([...seeds, new Uint8Array([bump])], programId);
    if (result.ok) return { address: result.value, bump };
    if (result.error !== "invalid-seeds") throw new RangeError(`findProgramAddress: ${result.error}`);
  }
  throw new RangeError("findProgramAddress: no viable bump");
}

export const TOKEN_2022_PROGRAM_ID: Address = addressFromBase58(abi.programs.token2022Program);
export const ASSOCIATED_TOKEN_PROGRAM_ID: Address = addressFromBase58(abi.programs.associatedTokenProgram);

// The ATA of `owner` for `mint`, derived with Token-2022 as the token program by default.
export function associatedTokenAddress(owner: Address, mint: Address, tokenProgram: Address = TOKEN_2022_PROGRAM_ID): ProgramAddress {
  return findProgramAddress([owner, tokenProgram, mint], ASSOCIATED_TOKEN_PROGRAM_ID);
}
