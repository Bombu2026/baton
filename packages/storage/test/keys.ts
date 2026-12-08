import { base64UrlDecode, concatBytes, fromHex, sha256, utf8 } from "@baton/engine";
import { webCryptoSigner, type Ed25519Signer } from "../src/data-item";

// Every key here lives in memory for one test run. None is written anywhere.
const ED25519 = { name: "Ed25519" } as const;

function bytesOf(hex: string): Uint8Array {
  const bytes = fromHex(hex);
  if (!bytes.ok) throw new Error(`bad hex ${hex}`);
  return bytes.value;
}

// RFC 8410: a PKCS#8 Ed25519 private key is this 16-byte header followed by the 32-byte seed.
const PKCS8_ED25519_HEADER = bytesOf("302e020100300506032b657004220420");

/** The key whose seed is SHA-256 of `label`, the rule of the turbo-sdk type 4 corpus. */
export async function signerFromSeed(label: string): Promise<Ed25519Signer> {
  const pkcs8 = new Uint8Array(concatBytes(PKCS8_ED25519_HEADER, sha256(utf8(label))));
  const privateKey = await crypto.subtle.importKey("pkcs8", pkcs8, ED25519, true, ["sign"]);
  const { x } = await crypto.subtle.exportKey("jwk", privateKey);
  const publicKey = base64UrlDecode(x ?? "");
  if (!publicKey.ok) throw new Error("no public key in the exported JWK");
  return webCryptoSigner(privateKey, publicKey.value);
}

/** A Web Crypto without Ed25519, like the browsers of before 2025. It still hashes. */
export const noEd25519 = {
  digest: (algorithm: AlgorithmIdentifier, data: BufferSource) => crypto.subtle.digest(algorithm, data),
  importKey: () => Promise.reject(new DOMException("no Ed25519", "NotSupportedError")),
  verify: () => Promise.reject(new DOMException("no Ed25519", "NotSupportedError")),
} as unknown as Pick<SubtleCrypto, "digest" | "importKey" | "verify">;

/** A fresh key, the way a browser tab makes one. */
export async function newSigner(): Promise<Ed25519Signer> {
  const pair = (await crypto.subtle.generateKey(ED25519, false, ["sign", "verify"])) as CryptoKeyPair;
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return webCryptoSigner(pair.privateKey, publicKey);
}
