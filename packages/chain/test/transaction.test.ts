import { describe, expect, test } from "bun:test";
import { toHex } from "@baton/engine";
import { addressFromBase58, addressToBase58 } from "../src/address";
import { serializeMessage } from "../src/message";
import {
  createTransaction,
  deserializeTransaction,
  isFullySigned,
  MAX_TRANSACTION_BYTES,
  missingSigners,
  serializeTransaction,
  transactionFromBase64,
  transactionId,
  transactionToBase64,
} from "../src/transaction";
import { hexBytes, vectors, type MessageCase } from "./vectors";

const signedCases: readonly MessageCase[] = [
  ...vectors.messages.generic,
  ...vectors.messages.cases.map((c) => c.case),
].filter((c) => c.transaction !== undefined);

describe("legacy transaction", () => {
  test("there are signed vectors with one and two signatures", () => {
    expect(signedCases.some((c) => c.header[0] === 1)).toBe(true);
    expect(signedCases.some((c) => c.header[0] === 2)).toBe(true);
  });

  for (const c of signedCases) {
    test(`decodes and re-encodes the Rust transaction: ${c.label}`, () => {
      const decoded = deserializeTransaction(hexBytes(c.transaction!));
      expect(decoded.ok).toBe(true);
      if (!decoded.ok) return;
      const tx = decoded.value;
      expect(toHex(serializeTransaction(tx))).toBe(c.transaction!);
      expect(toHex(tx.messageBytes)).toBe(c.message);
      expect(isFullySigned(tx)).toBe(true);
      expect(transactionId(tx)).toBe(c.signature!);
      // The forty-account vector only tests key ordering: it would not fit in a packet.
      if (tx.message.accountKeys.length < 40) expect(serializeTransaction(tx).length).toBeLessThanOrEqual(MAX_TRANSACTION_BYTES);
    });

    test(`an unsigned transaction carries zeroed signatures: ${c.label}`, () => {
      const decoded = deserializeTransaction(hexBytes(c.transaction!));
      if (!decoded.ok) throw new Error(decoded.error);
      const unsigned = createTransaction(decoded.value.message);
      expect(unsigned.signatures.length).toBe(c.header[0]);
      expect(isFullySigned(unsigned)).toBe(false);
      expect(missingSigners(unsigned).map(addressToBase58)).toEqual(c.accountKeys.slice(0, c.header[0]));
      expect(toHex(unsigned.messageBytes)).toBe(toHex(serializeMessage(decoded.value.message)));
    });
  }

  test("reads a partially signed Rust transaction and names the missing signer", () => {
    const c = signedCases.find((x) => x.header[0] === 2)!;
    const decoded = deserializeTransaction(hexBytes(c.partiallySigned!));
    if (!decoded.ok) throw new Error(decoded.error);
    expect(isFullySigned(decoded.value)).toBe(false);
    expect(missingSigners(decoded.value).length).toBe(1);
    const signed = new Set(c.signerAddresses!.slice(0, 1));
    expect(signed.has(addressToBase58(missingSigners(decoded.value)[0]!))).toBe(false);
  });

  test("round-trips through base64", () => {
    const c = signedCases[0]!;
    const decoded = deserializeTransaction(hexBytes(c.transaction!));
    if (!decoded.ok) throw new Error(decoded.error);
    const text = transactionToBase64(decoded.value);
    expect(text).toBe(Buffer.from(hexBytes(c.transaction!)).toString("base64"));
    const back = transactionFromBase64(text);
    expect(back.ok && toHex(serializeTransaction(back.value))).toBe(c.transaction!);
  });

  test("rejects a signature count that differs from the header, trailing bytes and bad base64", () => {
    const c = signedCases.find((x) => x.header[0] === 1)!;
    const bytes = hexBytes(c.transaction!);
    const twoSigs = new Uint8Array([2, ...bytes.slice(1, 65), ...bytes.slice(1)]);
    expect(deserializeTransaction(twoSigs)).toEqual({ ok: false, error: "signature-count-mismatch" });
    expect(deserializeTransaction(new Uint8Array([...bytes, 1])).ok).toBe(false);
    expect(transactionFromBase64("@@@").ok).toBe(false);
  });

  test("transactionId of an unsigned transaction is refused", () => {
    const c = signedCases[0]!;
    const decoded = deserializeTransaction(hexBytes(c.transaction!));
    if (!decoded.ok) throw new Error(decoded.error);
    expect(() => transactionId(createTransaction(decoded.value.message))).toThrow();
  });

  test("addresses decode from the vector header", () => {
    expect(addressToBase58(addressFromBase58(vectors.messages.testCluster.programId))).toBe(vectors.messages.testCluster.programId);
  });
});
