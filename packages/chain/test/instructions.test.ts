import { describe, expect, test } from "bun:test";
import { toHex } from "@baton/engine";
import abi from "../../../programs/baton_pot/abi.json";
import { clusterConfig, customClusterConfig, type ClusterConfig } from "../src/abi";
import { addressFromBase58, addressToBase58, associatedTokenAddress } from "../src/address";
import {
  createAssociatedTokenIdempotentInstruction,
  initInstruction,
  payInstruction,
  rotateInstruction,
  setComputeUnitLimitInstruction,
  setComputeUnitPriceInstruction,
} from "../src/instructions";
import type { Instruction } from "../src/message";
import { hexBytes, vectors, type ClusterCase, type VectorInstruction } from "./vectors";

const U64_MAX = (1n << 64n) - 1n;

function asVector(ix: Instruction): VectorInstruction {
  return {
    programId: addressToBase58(ix.programId),
    accounts: ix.accounts.map((m) => ({ address: addressToBase58(m.address), signer: m.signer, writable: m.writable })),
    data: toHex(ix.data),
  };
}

function testCluster(): ClusterConfig {
  const t = vectors.messages.testCluster;
  return customClusterConfig({
    programId: addressFromBase58(t.programId),
    mint: addressFromBase58(t.mint),
    coldKey: addressFromBase58(t.coldKey),
    initialResultKey: addressFromBase58(t.coldKey),
  });
}

function configOf(c: ClusterCase): ClusterConfig {
  return c.cluster === "test" ? testCluster() : clusterConfig(c.cluster);
}

describe("cluster configuration from abi.json", () => {
  test("the test cluster derives the same state, pot and pot ATA as Rust", () => {
    const config = testCluster();
    const t = vectors.messages.testCluster;
    expect(addressToBase58(config.state)).toBe(t.state);
    expect(addressToBase58(config.pot)).toBe(t.pot);
    expect(addressToBase58(config.potTokenAccount)).toBe(t.potTokenAccount);
  });

  for (const name of ["devnet", "mainnet"] as const) {
    test(`${name} addresses come from abi.json and match the derivation`, () => {
      const config = clusterConfig(name);
      const entry = abi.clusters[name];
      expect(addressToBase58(config.programId)).toBe(entry.programId);
      expect(addressToBase58(config.mint)).toBe(entry.mint);
      expect(addressToBase58(config.coldKey)).toBe(entry.coldKey);
      expect(addressToBase58(config.initialResultKey)).toBe(entry.initialResultKey);
      expect(addressToBase58(config.pot)).toBe(entry.pot.address);
      expect(addressToBase58(config.state)).toBe(entry.state.address);
      expect(addressToBase58(config.potTokenAccount)).toBe(entry.potTokenAccount);
      expect(config.placeholderKeys).toBe(entry.placeholderKeys);
    });
  }
});

describe("instructions built from abi.json equal the Rust ones", () => {
  for (const c of vectors.messages.cases) {
    test(`${c.case.label}`, () => {
      const config = configOf(c);
      const expected = c.case.instructions;
      const payer = addressFromBase58(c.case.payer);
      if (c.kind === "init") {
        expect([asVector(initInstruction(config, payer))]).toEqual([...expected]);
      } else if (c.kind === "rotate") {
        expect([asVector(rotateInstruction(config, addressFromBase58(c.newResultKey!)))]).toEqual([...expected]);
      } else {
        const max = c.case.label.includes("max");
        const winner = addressFromBase58(c.winner!);
        const built = [
          setComputeUnitLimitInstruction(c.computeUnitLimit!),
          setComputeUnitPriceInstruction(max ? U64_MAX : BigInt(c.computeUnitPrice!)),
          createAssociatedTokenIdempotentInstruction(payer, winner, config.mint),
          payInstruction(config, {
            resultKey: payer,
            destination: associatedTokenAddress(winner, config.mint).address,
            day: max ? U64_MAX : BigInt(c.day!),
            memo: hexBytes(c.memoHex!),
          }),
        ];
        expect(built.map(asVector)).toEqual([...expected]);
      }
    });
  }
});

describe("instruction limits from abi.json", () => {
  const config = clusterConfig("devnet");
  const key = config.coldKey;
  const pay = (memo: Uint8Array, day = 1n) => payInstruction(config, { resultKey: key, destination: key, day, memo });

  test("pay takes a memo of 1 to 256 bytes", () => {
    expect(() => pay(new Uint8Array(0))).toThrow(RangeError);
    expect(() => pay(new Uint8Array(257))).toThrow(RangeError);
    expect(pay(new Uint8Array(256)).data.length).toBe(265);
    expect(pay(new Uint8Array(1)).data.length).toBe(10);
  });

  test("pay takes a day in the u64 range", () => {
    expect(() => pay(new Uint8Array(1), -1n)).toThrow(RangeError);
    expect(() => pay(new Uint8Array(1), 1n << 64n)).toThrow(RangeError);
  });

  test("compute budget values stay in u32 and u64", () => {
    expect(() => setComputeUnitLimitInstruction(2 ** 32)).toThrow(RangeError);
    expect(() => setComputeUnitLimitInstruction(1.5)).toThrow(RangeError);
    expect(() => setComputeUnitPriceInstruction(-1n)).toThrow(RangeError);
    expect(() => setComputeUnitPriceInstruction(1n << 64n)).toThrow(RangeError);
  });

  test("rotate puts the new key in the data and as the third signer", () => {
    const newKey = config.initialResultKey;
    const ix = rotateInstruction(config, newKey);
    expect(toHex(ix.data.slice(1))).toBe(toHex(newKey));
    expect(ix.accounts.map((m) => [addressToBase58(m.address), m.signer, m.writable])).toEqual([
      [addressToBase58(config.coldKey), true, false],
      [addressToBase58(config.state), false, true],
      [addressToBase58(newKey), true, false],
    ]);
  });
});
