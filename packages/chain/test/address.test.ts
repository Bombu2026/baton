import { describe, expect, test } from "bun:test";
import { isOnCurve } from "@baton/engine";
import abi from "../../../programs/baton_pot/abi.json";
import {
  addressFromBase58,
  addressToBase58,
  associatedTokenAddress,
  createProgramAddress,
  findProgramAddress,
  isOnSolanaCurve,
  parseAddress,
} from "../src/address";
import { hexBytes, vectors } from "./vectors";

describe("Solana curve test", () => {
  test("matches solana-address bytes_are_curve_point on every vector", () => {
    for (const { label, bytes, onCurve } of vectors.curve) {
      expect({ label, onCurve: isOnSolanaCurve(hexBytes(bytes)) }).toEqual({ label, onCurve });
    }
  });

  test("counts small-order points as on the curve, unlike the strict engine check", () => {
    const smallOrder = vectors.curve.filter((v) => v.label.startsWith("order") || v.label.startsWith("identity"));
    expect(smallOrder.length).toBe(10);
    for (const v of smallOrder) expect(isOnSolanaCurve(hexBytes(v.bytes))).toBe(true);
    const nonCanonical = hexBytes(vectors.curve.find((v) => v.label === "non-canonical y=p (=0)")!.bytes);
    expect(isOnSolanaCurve(nonCanonical)).toBe(true);
    expect(isOnCurve(nonCanonical)).toBe(false);
  });

  test("rejects a length other than 32", () => {
    expect(isOnSolanaCurve(new Uint8Array(31))).toBe(false);
    expect(isOnSolanaCurve(new Uint8Array(33))).toBe(false);
  });
});

describe("program derived addresses", () => {
  test("find_program_address reproduces every Rust vector", () => {
    for (const v of vectors.pda.find) {
      const found = findProgramAddress(v.seeds.map(hexBytes), addressFromBase58(v.programId));
      expect({ label: v.label, address: addressToBase58(found.address), bump: found.bump }).toEqual({
        label: v.label,
        address: v.address,
        bump: v.bump,
      });
    }
  });

  test("create_program_address returns the Rust result or the same error", () => {
    for (const v of vectors.pda.create) {
      const result = createProgramAddress(v.seeds.map(hexBytes), addressFromBase58(v.programId));
      if (v.result.address !== undefined) {
        expect(result.ok && addressToBase58(result.value)).toBe(v.result.address);
      } else {
        const expected = v.result.error === "InvalidSeeds" ? "invalid-seeds" : "max-seed-length-exceeded";
        expect(result).toEqual({ ok: false, error: expected });
      }
    }
  });

  test("find_program_address refuses sixteen seeds, which leave no room for the bump", () => {
    const [v] = vectors.pda.findNone;
    expect(v!.isNone).toBe(true);
    expect(() => findProgramAddress(v!.seeds.map(hexBytes), addressFromBase58(v!.programId))).toThrow();
  });

  for (const cluster of ["devnet", "mainnet"] as const) {
    test(`${cluster}: pot, state and pot ATA equal abi.json`, () => {
      const c = abi.clusters[cluster];
      const programId = addressFromBase58(c.programId);
      const pot = findProgramAddress([new TextEncoder().encode("pot")], programId);
      const state = findProgramAddress([new TextEncoder().encode("state")], programId);
      expect(addressToBase58(pot.address)).toBe(c.pot.address);
      expect(pot.bump).toBe(c.pot.bump);
      expect(addressToBase58(state.address)).toBe(c.state.address);
      expect(state.bump).toBe(c.state.bump);
      const ata = associatedTokenAddress(pot.address, addressFromBase58(c.mint));
      expect(addressToBase58(ata.address)).toBe(c.potTokenAccount);
    });
  }
});

describe("address parsing", () => {
  test("round-trips base58", () => {
    expect(addressToBase58(addressFromBase58(abi.programs.systemProgram))).toBe("11111111111111111111111111111111");
    expect(addressToBase58(addressFromBase58(abi.programs.memoProgram))).toBe(abi.programs.memoProgram);
  });

  test("rejects bad characters and wrong lengths without throwing", () => {
    expect(parseAddress("0OIl")).toEqual({ ok: false, error: "invalid-base58" });
    expect(parseAddress("abc")).toEqual({ ok: false, error: "invalid-length" });
    expect(parseAddress(`${abi.programs.memoProgram}1`)).toEqual({ ok: false, error: "invalid-length" });
    expect(parseAddress("")).toEqual({ ok: false, error: "invalid-length" });
  });

  test("addressFromBase58 throws on an invalid constant", () => {
    expect(() => addressFromBase58("not an address")).toThrow();
  });

  test("returned addresses are copies", () => {
    const a = addressFromBase58(abi.programs.memoProgram);
    const b = addressFromBase58(abi.programs.memoProgram);
    expect(a).not.toBe(b);
    expect(a).toEqual(b);
  });
});
