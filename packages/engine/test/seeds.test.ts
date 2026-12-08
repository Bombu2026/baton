import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { APP_SALT_DEV, dayFromUnixSeconds, daySeed, playerSeed } from "../src/core/seeds";
import { toHex, u32le } from "../src/core/bytes";
import { lcgBytes } from "./helpers";

const nodeSha = (...parts: readonly Uint8Array[]): string => {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  return hash.digest("hex");
};

describe("seeds", () => {
  test("APP_SALT_DEV is the SHA-256 of 'baton/app-salt/dev/v1'", () => {
    expect(APP_SALT_DEV.length).toBe(32);
    expect(toHex(APP_SALT_DEV)).toBe(nodeSha(Buffer.from("baton/app-salt/dev/v1")));
  });

  test("daySeed hashes the tag, the salt and the little-endian day", () => {
    const salt = lcgBytes(1, 32);
    for (const day of [0, 1, 20_429, 0xffffffff]) {
      const expected = nodeSha(Buffer.from("baton/day/v1"), salt, u32le(day));
      expect(toHex(daySeed(day, salt))).toBe(expected);
    }
  });

  test("playerSeed hashes the tag, the day seed and the key", () => {
    const day = daySeed(20_429, APP_SALT_DEV);
    const key = lcgBytes(2, 32);
    const expected = nodeSha(Buffer.from("baton/player/v1"), day, key);
    expect(toHex(playerSeed(day, key))).toBe(expected);
  });

  test("different days, salts and players give different seeds", () => {
    const a = daySeed(1, APP_SALT_DEV);
    expect(toHex(a)).not.toBe(toHex(daySeed(2, APP_SALT_DEV)));
    expect(toHex(a)).not.toBe(toHex(daySeed(1, lcgBytes(9, 32))));
    expect(toHex(playerSeed(a, lcgBytes(3, 32)))).not.toBe(toHex(playerSeed(a, lcgBytes(4, 32))));
  });

  test("seed functions refuse malformed arguments", () => {
    expect(() => daySeed(-1, APP_SALT_DEV)).toThrow(RangeError);
    expect(() => daySeed(1.5, APP_SALT_DEV)).toThrow(RangeError);
    expect(() => daySeed(0x100000000, APP_SALT_DEV)).toThrow(RangeError);
    expect(() => playerSeed(new Uint8Array(31), new Uint8Array(32))).toThrow(RangeError);
    expect(() => playerSeed(new Uint8Array(32), new Uint8Array(33))).toThrow(RangeError);
  });

  test("dayFromUnixSeconds counts whole UTC days since the epoch", () => {
    expect(dayFromUnixSeconds(0)).toBe(0);
    expect(dayFromUnixSeconds(86_399)).toBe(0);
    expect(dayFromUnixSeconds(86_400)).toBe(1);
    expect(dayFromUnixSeconds(86_400.9)).toBe(1);
    const dec7 = Date.UTC(2026, 11, 7) / 1000;
    expect(dayFromUnixSeconds(dec7)).toBe(20_794);
    expect(dayFromUnixSeconds(dec7 - 1)).toBe(20_793);
  });

  test("dayFromUnixSeconds refuses negative and non-finite input", () => {
    expect(() => dayFromUnixSeconds(-1)).toThrow(RangeError);
    expect(() => dayFromUnixSeconds(Number.NaN)).toThrow(RangeError);
    expect(() => dayFromUnixSeconds(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
