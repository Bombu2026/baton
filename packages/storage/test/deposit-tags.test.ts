import { describe, expect, test } from "bun:test";
import type { Tag } from "../src/avro-tags";
import { dayFilter, depositTags, readDepositTags, type DepositLabel } from "../src/deposit-tags";

const DIGEST = "ab".repeat(32);
const replayLabel: DepositLabel = { network: "devnet", kind: "replay", day: 20_794, game: "toy-taps", digest: DIGEST, nonce: 515 };
const linkLabel: DepositLabel = { network: "mainnet", kind: "link", day: 20_794, game: null, digest: DIGEST, nonce: 7 };

const replace = (tags: readonly Tag[], name: string, value: string): Tag[] => tags.map((t) => (t.name === name ? { name, value } : t));
const problemOf = (tags: readonly Tag[]): string | null => {
  const read = readDepositTags(tags);
  return read.ok ? null : read.error;
};

describe("depositTags", () => {
  test("a run carries the app, the content type, its format, network, type, day, game, digest and nonce, in that order", () => {
    expect(depositTags(replayLabel)).toEqual([
      { name: "App-Name", value: "baton" },
      { name: "Content-Type", value: "application/json" },
      { name: "Baton-Format", value: "baton.replay.v1" },
      { name: "Baton-Network", value: "devnet" },
      { name: "Baton-Type", value: "replay" },
      { name: "Baton-Day", value: "20794" },
      { name: "Baton-Game", value: "toy-taps" },
      { name: "Baton-Digest", value: DIGEST },
      { name: "Baton-Nonce", value: "515" },
    ]);
  });

  test("a wallet link has no game tag", () => {
    const tags = depositTags(linkLabel);
    expect(tags.map((t) => t.name)).not.toContain("Baton-Game");
    expect(tags.find((t) => t.name === "Baton-Format")?.value).toBe("baton.link.v1");
  });

  test("refuses a run without a game, a link with one, or values it would not read back", () => {
    expect(() => depositTags({ ...replayLabel, game: null })).toThrow(RangeError);
    expect(() => depositTags({ ...linkLabel, game: "toy-taps" })).toThrow(RangeError);
    expect(() => depositTags({ ...replayLabel, day: -1 })).toThrow(RangeError);
    expect(() => depositTags({ ...replayLabel, digest: "AB".repeat(32) })).toThrow(RangeError);
  });
});

describe("readDepositTags", () => {
  test("reads back what depositTags writes, for both kinds", () => {
    expect(readDepositTags(depositTags(replayLabel))).toEqual({ ok: true, value: replayLabel });
    expect(readDepositTags(depositTags(linkLabel))).toEqual({ ok: true, value: linkLabel });
  });

  test("wants exactly the project's tags, in their order", () => {
    const tags = depositTags(replayLabel);
    expect(problemOf(tags.slice(1))).toBe("tag-names");
    expect(problemOf([...tags, { name: "Extra", value: "x" }])).toBe("tag-names");
    expect(problemOf([tags[1]!, tags[0]!, ...tags.slice(2)])).toBe("tag-names");
    expect(problemOf([])).toBe("tag-names");
  });

  test("names the first value it refuses", () => {
    const tags = depositTags(replayLabel);
    expect(problemOf(replace(tags, "App-Name", "Baton"))).toBe("app-name");
    expect(problemOf(replace(tags, "Content-Type", "text/plain"))).toBe("content-type");
    expect(problemOf(replace(tags, "Baton-Format", "baton.link.v1"))).toBe("format");
    expect(problemOf(replace(tags, "Baton-Network", "testnet"))).toBe("network");
    expect(problemOf(replace(tags, "Baton-Type", "engine"))).toBe("type");
    expect(problemOf(replace(tags, "Baton-Game", "Toy Taps"))).toBe("game");
    expect(problemOf(replace(tags, "Baton-Digest", "AB".repeat(32)))).toBe("digest");
    expect(problemOf(replace(tags, "Baton-Digest", "ab"))).toBe("digest");
  });

  test("reads numbers in one spelling only", () => {
    const tags = depositTags(replayLabel);
    for (const day of ["020794", "-1", "+5", "1e3", "4294967296", " 1", ""]) expect(problemOf(replace(tags, "Baton-Day", day))).toBe("day");
    for (const nonce of ["0515", "4294967296", "0x1", "5.0"]) expect(problemOf(replace(tags, "Baton-Nonce", nonce))).toBe("nonce");
    expect(readDepositTags(replace(tags, "Baton-Nonce", "0")).ok).toBe(true);
    expect(readDepositTags(replace(tags, "Baton-Nonce", "4294967295")).ok).toBe(true);
  });

  test("a link label with a game tag, or a run label without one, is the wrong tag list", () => {
    const link = depositTags(linkLabel);
    const withGame = [...link.slice(0, 6), { name: "Baton-Game", value: "toy-taps" }, ...link.slice(6)];
    expect(problemOf(withGame)).toBe("tag-names");
    expect(problemOf(depositTags(replayLabel).filter((t) => t.name !== "Baton-Game"))).toBe("tag-names");
  });
});

describe("dayFilter", () => {
  test("asks a gateway for one network, one type and one day of the app", () => {
    expect(dayFilter("mainnet", "link", 20_794)).toEqual([
      { name: "App-Name", values: ["baton"] },
      { name: "Baton-Network", values: ["mainnet"] },
      { name: "Baton-Type", values: ["link"] },
      { name: "Baton-Day", values: ["20794"] },
    ]);
  });
});
