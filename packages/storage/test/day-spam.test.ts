import { describe, expect, test } from "bun:test";
import { dayFilter } from "../src/deposit-tags";
import { readDay } from "../src/day-source";
import { MAX_PAGES } from "../src/gateway";
import { PAGE_SIZE, type BlockRef } from "../src/graphql";
import { DAY, honestReplay, testPlayer } from "../../verifier/test/fixtures";
import { GW_A, GW_B, options, outcome, runItem } from "./day-fixtures";
import { blockOn, chainOf, fakeNetwork, gateway, hostedOf, type Hosted } from "./fake-gateway";

// Blocks 100 to 819 are the day; 0 to 99 the day before; 820 to 919 the day after.
const CHAIN = chainOf(100, 819);
const OVER_THE_CAP = MAX_PAGES * PAGE_SIZE + 1;

// Free deposits with the four tags of the listing filter and nothing else: no proof of work, no valid data.
const junk = (count: number, block: (i: number) => BlockRef | null): Hosted[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `junk${i}`.padEnd(43, "x"),
    signature: "c2ln",
    owner: "b3du",
    tags: dayFilter("devnet", "replay", DAY).map((f) => ({ name: f.name, value: f.values[0]! })),
    size: 3,
    data: null,
    block: block(i),
  }));

async function dayWith(spam: readonly Hosted[], ignoreFilter = false) {
  const winner = await runItem(honestReplay(testPlayer(900), 80));
  const honest = hostedOf(winner, blockOn(CHAIN, 400));
  const net = fakeNetwork(gateway(GW_A, [honest, ...spam], { chain: CHAIN, ignoreFilter }), gateway(GW_B, [honest], { chain: CHAIN }));
  return { winner, source: await readDay(options(net.fetch)) };
}

describe("junk tagged for the day cannot cut the listing once the day is over (WF-01, V1)", () => {
  test("10,001 items mined after the cutoff on one gateway: the day stays complete and the honest run counts", async () => {
    const { winner, source } = await dayWith(junk(OVER_THE_CAP, (i) => blockOn(CHAIN, 820 + (i % 90))));

    expect(source.complete).toBe(true);
    expect(outcome(source, winner.id)).toBe("accepted");
    expect(source.gateways.find((g) => g.gateway === GW_A && g.kind === "replay")).toEqual({ gateway: GW_A, kind: "replay", items: 1, pages: 1, error: null });
  });

  test("10,001 items still pending", async () => {
    const { source } = await dayWith(junk(OVER_THE_CAP, () => null));
    expect(source.complete).toBe(true);
    expect(source.rejected).toEqual([]);
  });

  test("10,001 items tagged for the day but mined the day before, posted in advance", async () => {
    const { winner, source } = await dayWith(junk(OVER_THE_CAP, (i) => blockOn(CHAIN, i % 100)));
    expect(source.complete).toBe(true);
    expect(outcome(source, winner.id)).toBe("accepted");
  });

  test("a gateway that ignores the block range still stops at the first block after the day", async () => {
    const { winner, source } = await dayWith(junk(OVER_THE_CAP, (i) => blockOn(CHAIN, 820 + (i % 90))), true);
    expect(source.complete).toBe(true);
    expect(outcome(source, winner.id, "replay")).toBe("accepted");
  });

  test("a gateway that has not reached the cutoff yet leaves the day incomplete", async () => {
    const winner = await runItem(honestReplay(testPlayer(901), 80));
    const honest = hostedOf(winner, blockOn(CHAIN, 400));
    const net = fakeNetwork(gateway(GW_A, [honest], { chain: chainOf(100, 819, 500) }), gateway(GW_B, [honest], { chain: CHAIN }));

    const source = await readDay(options(net.fetch));

    expect(source.complete).toBe(false);
    expect(source.gateways.filter((g) => g.gateway === GW_A).map((g) => g.error)).toEqual(["behind", "behind"]);
  });
});
