import { describe, expect, test } from "bun:test";
import { APPROACH_TICKS, dealLegs, HALF_WIDTH_CLASSES, HALF_WIDTH_DECK, PASSES } from "../rules-content";
import { seedOf } from "./helpers";

const sorted = (values: readonly number[]): number[] => [...values].sort((a, b) => a - b);

describe("fixed content", () => {
  test("24 handoffs per game", () => {
    expect(PASSES).toBe(24);
  });

  test("24 distinct approach durations from 84 to 153 ticks", () => {
    expect(APPROACH_TICKS.length).toBe(PASSES);
    expect(new Set(APPROACH_TICKS).size).toBe(PASSES);
    expect(Math.min(...APPROACH_TICKS)).toBe(84);
    expect(Math.max(...APPROACH_TICKS)).toBe(153);
    expect(APPROACH_TICKS.every(Number.isInteger)).toBe(true);
    expect(APPROACH_TICKS.reduce((a, b) => a + b, 0)).toBe(2844);
  });

  test("three zone widths, eight handoffs each", () => {
    expect([...HALF_WIDTH_CLASSES]).toEqual([5, 7, 10]);
    expect(HALF_WIDTH_DECK.length).toBe(PASSES);
    for (const width of HALF_WIDTH_CLASSES) {
      expect(HALF_WIDTH_DECK.filter((w) => w === width).length).toBe(8);
    }
  });

  test("the content tables are frozen", () => {
    expect(Object.isFrozen(APPROACH_TICKS)).toBe(true);
    expect(Object.isFrozen(HALF_WIDTH_DECK)).toBe(true);
    expect(Object.isFrozen(HALF_WIDTH_CLASSES)).toBe(true);
  });
});

describe("dealLegs", () => {
  test("only permutes the fixed content", () => {
    for (let i = 0; i < 50; i++) {
      const legs = dealLegs(seedOf(i));
      expect(sorted(legs.approaches)).toEqual(sorted(APPROACH_TICKS));
      expect(sorted(legs.halfWidths)).toEqual(sorted(HALF_WIDTH_DECK));
    }
  });

  test("is deterministic for a seed", () => {
    expect(dealLegs(seedOf(7))).toEqual(dealLegs(seedOf(7)));
  });

  test("gives different orders to different seeds", () => {
    const orders = new Set(Array.from({ length: 50 }, (_, i) => JSON.stringify(dealLegs(seedOf(i)))));
    expect(orders.size).toBe(50);
  });

  test("rejects a seed that is not 32 bytes", () => {
    expect(() => dealLegs(new Uint8Array(31))).toThrow(RangeError);
  });
});
