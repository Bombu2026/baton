import { describe, expect, test } from "bun:test";
import { sha256 } from "../src/core/sha256";
import { toHex, utf8 } from "../src/core/bytes";
import { determinismCorpus } from "../src/testing/corpus";

const GAMES = 2000;
// Digest of the 2000 stateHashes. Any change means the toy rules or the core drifted.
const GOLDEN_DIGEST = "95dd275b8c599038fcfdcc356e863fac017ddfec61e254c4f7d39e3cfc09a0d8";

describe("determinism", () => {
  test("2000 toy games give the same stateHash on two runs", () => {
    const first = determinismCorpus(GAMES);
    const second = determinismCorpus(GAMES);
    expect(second).toEqual(first);
    expect(first.filter((h) => h.startsWith("error:"))).toEqual([]);
    expect(new Set(first).size).toBe(GAMES);
    expect(toHex(sha256(utf8(first.join("\n"))))).toBe(GOLDEN_DIGEST);
  });
});
