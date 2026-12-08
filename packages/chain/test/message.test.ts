import { describe, expect, test } from "bun:test";
import { toHex } from "@baton/engine";
import { addressFromBase58, addressToBase58 } from "../src/address";
import { compileLegacyMessage, deserializeMessage, serializeMessage, type Instruction } from "../src/message";
import { hexBytes, instructionsOf, vectors, type MessageCase } from "./vectors";

function compileCase(c: MessageCase) {
  return compileLegacyMessage(addressFromBase58(c.payer), instructionsOf(c), addressFromBase58(c.recentBlockhash));
}

const allCases: readonly MessageCase[] = [...vectors.messages.generic, ...vectors.messages.cases.map((c) => c.case)];

describe("legacy message", () => {
  for (const c of allCases) {
    test(`compiles like solana-message: ${c.label}`, () => {
      const message = compileCase(c);
      const { numRequiredSignatures, numReadonlySignedAccounts, numReadonlyUnsignedAccounts } = message.header;
      expect([numRequiredSignatures, numReadonlySignedAccounts, numReadonlyUnsignedAccounts]).toEqual([...c.header]);
      expect(message.accountKeys.map(addressToBase58)).toEqual([...c.accountKeys]);
      expect(toHex(serializeMessage(message))).toBe(c.message);
    });
  }

  test("deserializes every Rust message back to the same bytes", () => {
    for (const c of allCases) {
      const decoded = deserializeMessage(hexBytes(c.message));
      expect(decoded.ok).toBe(true);
      if (decoded.ok) expect(toHex(serializeMessage(decoded.value))).toBe(c.message);
    }
  });

  test("rejects trailing bytes, truncation and versioned messages", () => {
    const bytes = hexBytes(vectors.messages.generic[0]!.message);
    expect(deserializeMessage(new Uint8Array([...bytes, 0])).ok).toBe(false);
    expect(deserializeMessage(bytes.slice(0, bytes.length - 1)).ok).toBe(false);
    expect(deserializeMessage(new Uint8Array([0x80, ...bytes])).ok).toBe(false);
  });

  test("rejects an instruction index past the account keys", () => {
    const c = vectors.messages.cases.find((x) => x.kind === "init")!.case;
    const bytes = hexBytes(c.message);
    const corrupted = new Uint8Array(bytes);
    // Last instruction: program index, [3, a, b, c], [1, 0]. Point the program index past the keys.
    corrupted[corrupted.length - 7] = 200;
    expect(deserializeMessage(corrupted)).toEqual({ ok: false, error: "index-out-of-range" });
  });

  test("throws past 256 account keys", () => {
    const payer = addressFromBase58(vectors.messages.testCluster.coldKey);
    const accounts = Array.from({ length: 256 }, (_, i) => {
      const address = new Uint8Array(32);
      address[0] = i & 255;
      address[1] = (i >> 8) + 1;
      return { address, signer: false, writable: false };
    });
    const ix: Instruction = { programId: payer, accounts, data: new Uint8Array() };
    expect(() => compileLegacyMessage(payer, [ix], new Uint8Array(32))).toThrow(RangeError);
  });

  test("does not mutate its inputs", () => {
    const c = vectors.messages.generic[0]!;
    const instructions = instructionsOf(c);
    const before = JSON.stringify(instructions.map((ix) => ix.accounts.map((m) => [toHex(m.address), m.signer, m.writable])));
    compileLegacyMessage(addressFromBase58(c.payer), instructions, addressFromBase58(c.recentBlockhash));
    expect(JSON.stringify(instructions.map((ix) => ix.accounts.map((m) => [toHex(m.address), m.signer, m.writable])))).toBe(before);
  });
});
