import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addressFromBase58 } from "@baton/chain";
import { compareMints, mintMasks, parseAccountDump, type AccountDump } from "../lib/mint";

const FIXTURE = join(import.meta.dir, "../../../programs/baton_pot/tests-svm/fixtures/baton-mint.json");
const REAL_MINT = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump";
const TEST_MINT = "8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ";
const SUPPLY = { start: 36, end: 44 };
const POINTER_ADDRESS = { start: 202, end: 234 };
const METADATA_MINT = { start: 270, end: 302 };

const real = (): AccountDump => {
  const dump = parseAccountDump(readFileSync(FIXTURE, "utf8"));
  if (!dump.ok) throw new Error(dump.error);
  return dump.value;
};

const withBytes = (dump: AccountDump, pubkey: string, writes: readonly (readonly [number, Uint8Array])[]): AccountDump => {
  const data = new Uint8Array(dump.data);
  for (const [offset, bytes] of writes) data.set(bytes, offset);
  return { ...dump, pubkey, data };
};

const copyOf = (dump: AccountDump): AccountDump => {
  const self = addressFromBase58(TEST_MINT);
  return withBytes(dump, TEST_MINT, [
    [SUPPLY.start, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 0])],
    [POINTER_ADDRESS.start, self],
    [METADATA_MINT.start, self],
  ]);
};

describe("parseAccountDump", () => {
  test("reads the solana account --output json of the real mint", () => {
    const dump = real();
    expect(dump.pubkey).toBe(REAL_MINT);
    expect(dump.owner).toBe("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
    expect(dump.data.length).toBe(364);
    expect(dump.space).toBe(364);
  });

  test("refuses a dump whose data is not base64", () => {
    const text = JSON.stringify({ pubkey: REAL_MINT, account: { data: ["AAAA", "base58"], owner: "x", executable: false, space: 3 } });
    expect(parseAccountDump(text).ok).toBe(false);
  });
});

describe("mintMasks", () => {
  test("masks the supply and the two mint fields of the metadata extensions", () => {
    const masks = mintMasks(real().data);
    expect(masks.ok).toBe(true);
    if (!masks.ok) return;
    expect(masks.value.map(({ start, end }) => ({ start, end }))).toEqual([SUPPLY, POINTER_ADDRESS, METADATA_MINT]);
  });

  test("refuses data without the two extensions", () => {
    expect(mintMasks(real().data.slice(0, 166)).ok).toBe(false);
  });
});

describe("compareMints", () => {
  test("the real mint equals itself", () => {
    const result = compareMints(real(), real());
    expect(result).toMatchObject({ equal: true, size: 364, diffs: [], problems: [] });
  });

  test("a copy at another address with another supply is equal once masked", () => {
    expect(compareMints(real(), copyOf(real()))).toMatchObject({ equal: true, diffs: [], problems: [] });
  });

  test("a copy with other decimals differs at byte 44", () => {
    const copy = withBytes(copyOf(real()), TEST_MINT, [[44, new Uint8Array([9])]]);
    expect(compareMints(real(), copy)).toMatchObject({ equal: false, diffs: [44] });
  });

  test("a mint authority left on the copy differs", () => {
    const copy = withBytes(copyOf(real()), TEST_MINT, [[0, new Uint8Array([1, 0, 0, 0, 7])]]);
    expect(compareMints(real(), copy)).toMatchObject({ equal: false, diffs: [0, 4] });
  });

  test("a masked mint field must still point at the account itself", () => {
    const copy = withBytes(copyOf(real()), TEST_MINT, [[POINTER_ADDRESS.start, addressFromBase58(REAL_MINT)]]);
    const result = compareMints(real(), copy);
    expect(result.equal).toBe(false);
    expect(result.problems).toEqual(["copy: metadata-pointer address is not the account itself"]);
  });

  test("another size or owner is a problem", () => {
    const shorter = { ...copyOf(real()), data: copyOf(real()).data.slice(0, 300), space: 300 };
    expect(compareMints(real(), shorter).equal).toBe(false);
    const owner = { ...copyOf(real()), owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" };
    expect(compareMints(real(), owner).problems).toContain("owner differs");
  });
});
