import { describe, expect, test } from "bun:test";
import { concatBytes, toHex } from "@baton/engine";
import { addressFromBase58, addressToBase58 } from "../src/address";
import { KeypairError, loadKeypairFile, signerFromKeypairJson, signerFromSecretKey, type Signer } from "../src/keypair";
import { compileLegacyMessage } from "../src/message";
import {
  createTransaction,
  deserializeTransaction,
  serializeTransaction,
  signTransaction,
  verifyTransactionSignatures,
} from "../src/transaction";
import { hexBytes, instructionsOf, vectors, type MessageCase } from "./vectors";

async function signersOf(c: MessageCase): Promise<readonly Signer[]> {
  return Promise.all(
    c.signerSeeds!.map((seed, i) => signerFromSecretKey(concatBytes(hexBytes(seed), addressFromBase58(c.signerAddresses![i]!)))),
  );
}

function unsignedOf(c: MessageCase) {
  const message = compileLegacyMessage(addressFromBase58(c.payer), instructionsOf(c), addressFromBase58(c.recentBlockhash));
  return createTransaction(message);
}

const signedCases = [...vectors.messages.generic, ...vectors.messages.cases.map((c) => c.case)].filter((c) => c.signerSeeds);

describe("keypair loading", () => {
  test("a CLI keypair JSON gives the Rust address", async () => {
    for (const { json, address } of vectors.keypairs) {
      const signer = await signerFromKeypairJson(json);
      expect(addressToBase58(signer.address)).toBe(address);
    }
  });

  test("loadKeypairFile reads through the injected reader and keeps only the address and sign", async () => {
    const { json, address } = vectors.keypairs[0]!;
    const paths: string[] = [];
    const signer = await loadKeypairFile("/keys/test.json", async (path) => {
      paths.push(path);
      return json;
    });
    expect(paths).toEqual(["/keys/test.json"]);
    expect(addressToBase58(signer.address)).toBe(address);
    expect(Object.keys(signer).sort()).toEqual(["address", "sign"]);
  });

  test("refuses a keypair whose last 32 bytes are not its public key", async () => {
    const [a, b] = vectors.keypairs;
    const secretA = JSON.parse(a!.json) as number[];
    const secretB = JSON.parse(b!.json) as number[];
    const mixed = JSON.stringify([...secretA.slice(0, 32), ...secretB.slice(32)]);
    await expect(signerFromKeypairJson(mixed)).rejects.toEqual(new KeypairError("public-key-mismatch"));
  });

  test("refuses malformed JSON, wrong lengths and non-byte values without echoing them", async () => {
    await expect(signerFromKeypairJson("{")).rejects.toEqual(new KeypairError("invalid-json"));
    await expect(signerFromKeypairJson("[1,2,3]")).rejects.toEqual(new KeypairError("invalid-length"));
    const bad = JSON.stringify(Array.from({ length: 64 }, (_, i) => (i === 3 ? 256 : 1)));
    await expect(signerFromKeypairJson(bad)).rejects.toEqual(new KeypairError("invalid-byte"));
    const error = await signerFromKeypairJson(bad).catch((e: unknown) => e);
    expect(String(error)).not.toContain("256");
  });

  test("does not modify the caller's secret", async () => {
    const { json } = vectors.keypairs[0]!;
    const secret = new Uint8Array(JSON.parse(json) as number[]);
    const copy = new Uint8Array(secret);
    await signerFromSecretKey(secret);
    expect(secret).toEqual(copy);
  });
});

describe("signing", () => {
  for (const c of signedCases) {
    test(`signs exactly like solana-transaction: ${c.label}`, async () => {
      const signers = await signersOf(c);
      const signed = await signTransaction(unsignedOf(c), signers);
      expect(toHex(serializeTransaction(signed))).toBe(c.transaction!);
      expect(await verifyTransactionSignatures(signed)).toEqual(signed.signatures.map(() => true));
    });
  }

  test("a partial signature matches Rust partial_sign, then the second signer completes it", async () => {
    const c = signedCases.find((x) => x.header[0] === 2)!;
    const [first, second] = await signersOf(c);
    const partial = await signTransaction(unsignedOf(c), [first!]);
    expect(toHex(serializeTransaction(partial))).toBe(c.partiallySigned!);
    const received = deserializeTransaction(serializeTransaction(partial));
    if (!received.ok) throw new Error(received.error);
    const complete = await signTransaction(received.value, [second!]);
    expect(toHex(serializeTransaction(complete))).toBe(c.transaction!);
    expect(toHex(serializeTransaction(partial))).toBe(c.partiallySigned!);
  });

  test("an invalid partial signature is reported", async () => {
    const c = signedCases.find((x) => x.header[0] === 2)!;
    const decoded = deserializeTransaction(hexBytes(c.partiallySigned!));
    if (!decoded.ok) throw new Error(decoded.error);
    const forged = { ...decoded.value, signatures: decoded.value.signatures.map((s) => s.map((b) => b ^ 1)) };
    const checks = await verifyTransactionSignatures(forged);
    expect(checks.every((ok) => !ok)).toBe(true);
  });

  test("refuses a signer the message does not require", async () => {
    const c = signedCases.find((x) => x.header[0] === 1)!;
    const stranger = await signerFromKeypairJson(vectors.keypairs[2]!.json);
    await expect(signTransaction(unsignedOf(c), [stranger])).rejects.toThrow("not a required signer");
  });
});
