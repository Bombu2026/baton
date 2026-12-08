import { describe, expect, test } from "bun:test";
import { rngFromSeed, rngInt, rngNext, shuffle, type RngState } from "../src/core/rng";
import { fromHex } from "../src/core/bytes";
import { refFromSeed, refInt, refNext, refShuffle, type RefState } from "./reference/sfc32-ref";
import vectors from "./vectors/sfc32.json";
import { lcgBytes, unwrap } from "./helpers";

const toRef = (state: RngState): RefState => [
  BigInt(state[0] >>> 0),
  BigInt(state[1] >>> 0),
  BigInt(state[2] >>> 0),
  BigInt(state[3] >>> 0),
];

const fromRef = (state: RefState): RngState => [
  Number(state[0]) | 0,
  Number(state[1]) | 0,
  Number(state[2]) | 0,
  Number(state[3]) | 0,
];

describe("sfc32 core", () => {
  test("matches the BigInt reference for 5000 draws from several states", () => {
    const starts: readonly RngState[] = [
      [0, 0, 0, 0],
      [1, 2, 3, 4],
      [-1, -1, -1, -1],
      [0x9e3779b9 | 0, 0x243f6a88, 0x85a308d3 | 0, 0x13198a2e],
    ];
    for (const start of starts) {
      let state = start;
      let ref = toRef(start);
      for (let i = 0; i < 5000; i++) {
        const got = rngNext(state);
        const want = refNext(ref);
        expect(got.value).toBe(want.value);
        state = got.state;
        ref = want.state;
      }
      expect(toRef(state)).toEqual(ref);
    }
  });

  test("returns u32 values and a new state without mutating the old one", () => {
    const state: RngState = [5, 6, 7, 8];
    const snapshot = [...state];
    const draw = rngNext(state);
    expect([...state]).toEqual(snapshot);
    expect(draw.state).not.toBe(state);
    expect(Number.isInteger(draw.value)).toBe(true);
    expect(draw.value).toBeGreaterThanOrEqual(0);
    expect(draw.value).toBeLessThan(4294967296);
  });
});

describe("rngFromSeed", () => {
  test("folds 32 bytes and warms up like the reference", () => {
    for (let s = 0; s < 50; s++) {
      const seed = lcgBytes(s, 32);
      expect(toRef(rngFromSeed(seed))).toEqual(refFromSeed(seed));
    }
  });

  test("refuses a seed that is not 32 bytes", () => {
    expect(() => rngFromSeed(new Uint8Array(31))).toThrow(RangeError);
    expect(() => rngFromSeed(new Uint8Array(33))).toThrow(RangeError);
  });
});

describe("rngInt", () => {
  const bounds = [1, 2, 3, 7, 10, 100, 0x80000001, 0xfffffffe, 0x100000000];

  test("matches the reference rejection sampler, including rejections", () => {
    for (const n of bounds) {
      let state = rngFromSeed(lcgBytes(n % 1000, 32));
      let ref = toRef(state);
      for (let i = 0; i < 500; i++) {
        const got = rngInt(state, n);
        const want = refInt(ref, n);
        expect(got.value).toBe(want.value);
        expect(toRef(got.state)).toEqual(want.state);
        expect(got.value).toBeGreaterThanOrEqual(0);
        expect(got.value).toBeLessThan(n);
        state = got.state;
        ref = want.state;
      }
    }
  });

  test("rejects draws below the threshold instead of folding them", () => {
    const n = 0x80000001;
    let state: RngState = [0, 0, 0, 0];
    let consumedExtra = false;
    for (let i = 0; i < 64 && !consumedExtra; i++) {
      const one = rngNext(state);
      const viaInt = rngInt(state, n);
      consumedExtra = viaInt.state[3] !== one.state[3];
      state = one.state;
    }
    expect(consumedExtra).toBe(true);
  });

  test("is close to uniform for n = 3", () => {
    let state = rngFromSeed(lcgBytes(99, 32));
    const counts = [0, 0, 0];
    for (let i = 0; i < 30000; i++) {
      const draw = rngInt(state, 3);
      counts[draw.value] = counts[draw.value]! + 1;
      state = draw.state;
    }
    for (const count of counts) expect(Math.abs(count - 10000)).toBeLessThan(400);
  });

  test("refuses invalid bounds", () => {
    const state: RngState = [1, 2, 3, 4];
    for (const n of [0, -1, 1.5, 0x100000001, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => rngInt(state, n)).toThrow(RangeError);
    }
  });
});

describe("shuffle", () => {
  test("matches the reference Fisher-Yates and keeps the input intact", () => {
    const items = Object.freeze(Array.from({ length: 52 }, (_, i) => i));
    let state = rngFromSeed(lcgBytes(52, 32));
    let ref = toRef(state);
    for (let round = 0; round < 20; round++) {
      const got = shuffle(state, items);
      const want = refShuffle(ref, items);
      expect([...got.items]).toEqual(want.items);
      expect([...got.items].sort((a, b) => a - b)).toEqual([...items]);
      state = got.state;
      ref = want.state;
    }
  });

  test("handles empty and single-item lists without drawing", () => {
    const state: RngState = [1, 2, 3, 4];
    expect(shuffle(state, []).items).toEqual([]);
    const single = shuffle(state, ["a"]);
    expect(single.items).toEqual(["a"]);
    expect(single.state).toEqual(state);
  });
});

describe("frozen vectors", () => {
  test("reproduces every vector in vectors/sfc32.json", () => {
    for (const vector of vectors.seeded) {
      let state = rngFromSeed(unwrap(fromHex(vector.seed)));
      expect([...state].map((w) => w >>> 0)).toEqual(vector.stateAfterSeed);
      const outputs: number[] = [];
      for (let i = 0; i < vector.next.length; i++) {
        const draw = rngNext(state);
        outputs.push(draw.value);
        state = draw.state;
      }
      expect(outputs).toEqual(vector.next);
      const ints: number[] = [];
      for (const n of vector.intBounds) {
        const draw = rngInt(state, n);
        ints.push(draw.value);
        state = draw.state;
      }
      expect(ints).toEqual(vector.ints);
      expect([...shuffle(state, vector.shuffleInput).items]).toEqual(vector.shuffled);
    }
    for (const vector of vectors.raw) {
      const [a = 0, b = 0, c = 0, d = 0] = vector.state;
      let state = fromRef([BigInt(a), BigInt(b), BigInt(c), BigInt(d)]);
      const outputs: number[] = [];
      for (let i = 0; i < vector.next.length; i++) {
        const draw = rngNext(state);
        outputs.push(draw.value);
        state = draw.state;
      }
      expect(outputs).toEqual(vector.next);
    }
  });
});
