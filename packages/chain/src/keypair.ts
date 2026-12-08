import { fromHex } from "@baton/engine";
import { ADDRESS_BYTES, type Address } from "./address";

// The signing side of a key: its address and a sign function. The private key lives in a
// non-extractable CryptoKey captured by `sign`; no property exposes it.
export type Signer = {
  readonly address: Address;
  readonly sign: (message: Uint8Array) => Promise<Uint8Array>;
};
export type KeypairErrorCode = "invalid-json" | "invalid-length" | "invalid-byte" | "public-key-mismatch" | "unsupported";
export type ReadText = (path: string) => Promise<string>;

// Carries a code only: never a byte, a path fragment or a value read from the key.
export class KeypairError extends Error {
  override readonly name = "KeypairError";
  constructor(readonly code: KeypairErrorCode) {
    super(`keypair rejected: ${code}`);
  }
}

const SECRET_KEY_BYTES = 64;
const SEED_BYTES = 32;
export const SIGNATURE_BYTES = 64;
// PKCS#8 wrapping of an Ed25519 seed (RFC 8410): SEQUENCE, version 0, OID 1.3.101.112, OCTET STRING.
const PKCS8_ED25519_PREFIX = fromHex("302e020100300506032b657004220420");
const PROOF_MESSAGE = new TextEncoder().encode("baton/chain/keypair-check/v1");

// Web Crypto takes ArrayBuffer-backed views only.
const owned = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(bytes);

async function importSeed(seed: Uint8Array): Promise<CryptoKey> {
  if (!PKCS8_ED25519_PREFIX.ok) throw new KeypairError("unsupported");
  const der = new Uint8Array(PKCS8_ED25519_PREFIX.value.length + seed.length);
  der.set(PKCS8_ED25519_PREFIX.value);
  der.set(seed, PKCS8_ED25519_PREFIX.value.length);
  try {
    return await crypto.subtle.importKey("pkcs8", der, { name: "Ed25519" }, false, ["sign"]);
  } finally {
    der.fill(0);
  }
}

async function signWith(key: CryptoKey, message: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, key, owned(message)));
}

export async function verifyEd25519(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): Promise<boolean> {
  if (publicKey.length !== ADDRESS_BYTES || signature.length !== SIGNATURE_BYTES) return false;
  const key = await crypto.subtle.importKey("raw", owned(publicKey), { name: "Ed25519" }, false, ["verify"]);
  return crypto.subtle.verify({ name: "Ed25519" }, key, owned(signature), owned(message));
}

// `secret` is a Solana CLI keypair: the 32-byte seed, then the 32-byte public key. The caller's
// array is left as it is; the local copies of the seed are zeroed once imported. The public key
// is checked by a proof of possession: a signature by the seed must verify under the last 32
// bytes. Web Crypto cannot read the public key of a non-extractable private key, and exporting
// it as JWK would copy the seed into an immutable string.
export async function signerFromSecretKey(secret: Uint8Array): Promise<Signer> {
  if (secret.length !== SECRET_KEY_BYTES) throw new KeypairError("invalid-length");
  const seed = secret.slice(0, SEED_BYTES);
  const address = secret.slice(SEED_BYTES);
  let key: CryptoKey;
  try {
    key = await importSeed(seed);
  } finally {
    seed.fill(0);
  }
  if (!(await verifyEd25519(address, PROOF_MESSAGE, await signWith(key, PROOF_MESSAGE)))) {
    throw new KeypairError("public-key-mismatch");
  }
  return { address, sign: (message) => signWith(key, message) };
}

function parseSecret(text: string): Uint8Array {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new KeypairError("invalid-json");
  }
  if (!Array.isArray(parsed)) throw new KeypairError("invalid-json");
  if (parsed.length !== SECRET_KEY_BYTES) throw new KeypairError("invalid-length");
  const out = new Uint8Array(SECRET_KEY_BYTES);
  for (let i = 0; i < SECRET_KEY_BYTES; i++) {
    const value: unknown = parsed[i];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 255) {
      out.fill(0);
      throw new KeypairError("invalid-byte");
    }
    out[i] = value;
  }
  return out;
}

export async function signerFromKeypairJson(text: string): Promise<Signer> {
  const secret = parseSecret(text);
  try {
    return await signerFromSecretKey(secret);
  } finally {
    secret.fill(0);
  }
}

const readFileText: ReadText = (path) => Bun.file(path).text();

// Loads a keypair file of the Solana CLI by its path. The file content never leaves this call.
export async function loadKeypairFile(path: string, readText: ReadText = readFileText): Promise<Signer> {
  return signerFromKeypairJson(await readText(path));
}
