import { describe, expect, test } from "bun:test";
import { dayFilter } from "../src/deposit-tags";
import { readDay } from "../src/day-source";
import { MAX_PAGES, SATURATION_ITEMS } from "../src/gateway";
import { PAGE_SIZE, type BlockRef } from "../src/graphql";
import { DAY, honestReplay, testPlayer } from "../../verifier/test/fixtures";
import { GW_A, GW_B, options, outcome, rawRequests, runItem } from "./day-fixtures";
import { blockOn, chainOf, fakeNetwork, gateway, hostedOf, type Hosted } from "./fake-gateway";

// Blocks 100 to 819 are the day; 0 to 99 the day before; 820 to 919 the day after.
const CHAIN = chainOf(100, 819);
const OVER_THE_CAP = MAX_PAGES * PAGE_SIZE + 1;

// Free deposits with the four tags of the listing filter and nothing else: no proof of work, no valid data.
const junk = (count: number, block: (i: number) => BlockRef | null, kind: "replay" | "link" = "replay"): Hosted[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `junk${kind}${i}`.padEnd(43, "x"),
    signature: "c2ln",
    owner: "b3du",
    tags: dayFilter("devnet", kind, DAY).map((f) => ({ name: f.name, value: f.values[0]! })),
    size: 3,
    data: null,
    block: block(i),
  }));

async function dayWith(spam: readonly Hosted[], ignoreFilter = false, other: { readonly down?: boolean } = {}) {
  const winner = await runItem(honestReplay(testPlayer(900), 80));
  const honest = hostedOf(winner, blockOn(CHAIN, 400));
  const net = fakeNetwork(gateway(GW_A, [honest, ...spam], { chain: CHAIN, ignoreFilter }), gateway(GW_B, [honest], { chain: CHAIN, ...other }));
  return { winner, net, source: await readDay(options(net.fetch)) };
}

const inTheDay = (i: number): BlockRef => blockOn(CHAIN, 100 + (i % 720));

describe("junk tagged for the day cannot cut the listing once the day is over (WF-01, V1)", () => {
  test("10,001 items mined after the cutoff on one gateway: the day stays complete and the honest run counts", async () => {
    const { winner, source } = await dayWith(junk(OVER_THE_CAP, (i) => blockOn(CHAIN, 820 + (i % 90))));

    expect(source.complete).toBe(true);
    expect(outcome(source, winner.id)).toBe("accepted");
    expect(source.gateways.find((g) => g.gateway === GW_A && g.kind === "replay")).toEqual({ gateway: GW_A, kind: "replay", items: 1, pages: 1, error: null, saturated: false, malformed: 0 });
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

describe("10,000 items in the blocks of the day saturate it: nothing is read, the day is burnt (V1, WF-01)", () => {
  test("9,998 junk items and the honest run stay under the threshold: the junk is rejected from the listing alone", async () => {
    const { winner, net, source } = await dayWith(junk(SATURATION_ITEMS - 2, inTheDay));

    expect(source).toMatchObject({ saturated: false, complete: true });
    expect(outcome(source, winner.id)).toBe("accepted");
    expect(rawRequests(net.requests)).toEqual([`GET ${GW_A}/raw/${winner.id}`]);
  });

  test("10,000 junk items on one gateway: saturated, incomplete, and no /raw is read", async () => {
    const { net, source } = await dayWith(junk(SATURATION_ITEMS, inTheDay));

    expect(source).toMatchObject({ saturated: true, complete: false, replays: [], links: [], rejected: [], disagreements: [] });
    expect(rawRequests(net.requests)).toEqual([]);
    expect(source.gateways.find((g) => g.gateway === GW_A && g.kind === "replay")).toMatchObject({ items: SATURATION_ITEMS, saturated: true, error: null });
    expect(source.gateways.find((g) => g.gateway === GW_B && g.kind === "replay")).toMatchObject({ items: 1, saturated: false });
  });

  test("the honest run counts toward the threshold like any other id", async () => {
    const { source } = await dayWith(junk(SATURATION_ITEMS - 1, inTheDay));
    expect(source.saturated).toBe(true);
  });

  test("saturation on one gateway wins over an error on the other", async () => {
    const { source } = await dayWith(junk(SATURATION_ITEMS, inTheDay), false, { down: true });
    expect(source).toMatchObject({ saturated: true, complete: false });
    expect(source.gateways.filter((g) => g.gateway === GW_B).map((g) => g.error)).toEqual(["network", "network"]);
  });

  test("links saturate the day as well", async () => {
    const { source } = await dayWith(junk(SATURATION_ITEMS, inTheDay, "link"));
    expect(source).toMatchObject({ saturated: true, complete: false, replays: [] });
  });
});
