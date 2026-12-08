import { KeypairError, signerFromKeypairJson, signerFromSecretKey, type ReadText, type Signer } from "@baton/chain";
import { base58Decode } from "@baton/engine";

const SECRET_KEY_BYTES = 64;
const readFileText: ReadText = (path) => Bun.file(path).text();

// Loads a key by its path: a Solana CLI keypair (JSON array of 64 bytes) or the same 64 bytes in
// base58, the form a GitHub secret holds. Errors carry a code only, never a byte of the file.
export async function loadSigner(path: string, readText: ReadText = readFileText): Promise<Signer> {
  const text = (await readText(path)).trim();
  if (text.startsWith("[")) return signerFromKeypairJson(text);
  const decoded = base58Decode(text);
  if (!decoded.ok) throw new KeypairError("invalid-byte");
  const secret = decoded.value;
  try {
    if (secret.length !== SECRET_KEY_BYTES) throw new KeypairError("invalid-length");
    return await signerFromSecretKey(secret);
  } finally {
    secret.fill(0);
  }
}
