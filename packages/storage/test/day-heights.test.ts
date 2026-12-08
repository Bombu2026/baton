import { describe, expect, test } from "bun:test";
import { dayHeights } from "../src/day-heights";
import { DAY } from "../../verifier/test/fixtures";
import { CUTOFF, START } from "./day-fixtures";
import { chainOf, fakeNetwork, gateway, type FakeChain } from "./fake-gateway";

const GW = "https://gw.test";
const heightsOn = (chain: FakeChain) => {
  const net = fakeNetwork(gateway(GW, [], { chain }));
  return { net, read: () => dayHeights(GW, DAY, net.fetch) };
};

describe("dayHeights finds the blocks of the day on one gateway", () => {
  test("the first block dated from 00:00 and the last one dated before the cutoff", async () => {
    const chain = chainOf(100, 819);
    expect([chain.timestampOf(99) < START, chain.timestampOf(100), chain.timestampOf(819) < CUTOFF, chain.timestampOf(820)]).toEqual([true, START, true, CUTOFF]);

    expect(await heightsOn(chain).read()).toEqual({ ok: true, value: { min: 100, max: 819 } });
  });

  test("on a chain of two million blocks it asks fewer than 50 GraphQL questions", async () => {
    const { net, read } = heightsOn(chainOf(1_900_000, 1_900_719, 2_000_000));
    expect(await read()).toEqual({ ok: true, value: { min: 1_900_000, max: 1_900_719 } });
    expect(net.requests.length).toBeLessThan(50);
    expect(new Set(net.requests)).toEqual(new Set([`POST ${GW}/graphql`]));
  });

  test("no block dated in the day: nothing to list", async () => {
    const gap: FakeChain = { tip: 200, timestampOf: (h) => (h < 100 ? START - 1000 + h : CUTOFF + h) };
    expect(await heightsOn(gap).read()).toEqual({ ok: true, value: null });
  });

  test("a gateway whose last block is still before the cutoff has not seen the whole day", async () => {
    expect(await heightsOn(chainOf(100, 819, 500)).read()).toEqual({ ok: false, error: "behind" });
  });

  test("names a gateway that fails or skips a block", async () => {
    expect(await dayHeights(GW, DAY, fakeNetwork(gateway(GW, [], { down: true })).fetch)).toEqual({ ok: false, error: "network" });
    expect(await dayHeights(GW, DAY, fakeNetwork(gateway(GW, [], { graphqlStatus: 502 })).fetch)).toEqual({ ok: false, error: "http-502" });
    const holes: FakeChain = { tip: 1000, timestampOf: () => Number.NaN };
    expect(await heightsOn(holes).read()).toEqual({ ok: false, error: "bad-shape" });
    const empty = () => Promise.resolve(Response.json({ data: { blocks: { edges: [] } } }));
    expect(await dayHeights(GW, DAY, empty)).toEqual({ ok: false, error: "missing-block" });
  });
});
