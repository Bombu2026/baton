import { describe, expect, test } from "bun:test";
import { utf8 } from "@baton/engine";
import { DEFAULT_GATEWAYS, fetchItemData, listItems, MAX_PAGES, SATURATION_ITEMS } from "../src/gateway";
import type { TagFilter } from "../src/deposit-tags";
import type { HeightRange } from "../src/graphql";
import type { Fetch } from "../src/types";
import { fakeNetwork, gateway, type Hosted } from "./fake-gateway";

const GW = "https://gw.test";
const FILTER: readonly TagFilter[] = [{ name: "App-Name", values: ["baton"] }];

function hosted(count: number, tags = [{ name: "App-Name", value: "baton" }]): Hosted[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `item-${String(i).padStart(4, "0")}`.padEnd(43, "x"),
    signature: "c2ln",
    owner: "b3du",
    tags,
    size: 2,
    data: utf8("{}"),
    block: { height: 1000 + i, timestamp: 1_796_601_600 + i },
  }));
}

const ALL: HeightRange = { min: 0, max: 1_000_000 };

const json = (value: unknown): Response => Response.json(value);
const once = (...replies: Response[]): Fetch => {
  let i = 0;
  return () => Promise.resolve(replies[Math.min(i++, replies.length - 1)]!.clone());
};

describe("listItems", () => {
  test("defaults to turbo-gateway.com then arweave.net", () => {
    expect(DEFAULT_GATEWAYS).toEqual(["https://turbo-gateway.com", "https://arweave.net"]);
  });

  test("follows the cursor through pages of 100 and only asks GraphQL", async () => {
    const net = fakeNetwork(gateway(GW, [...hosted(250), ...hosted(3, [{ name: "App-Name", value: "other" }])]));

    const listing = await listItems(GW, FILTER, ALL, net.fetch);

    expect(listing.error).toBeNull();
    expect(listing.pages).toBe(3);
    expect(listing.items).toHaveLength(250);
    expect(new Set(listing.items.map((i) => i.id)).size).toBe(250);
    expect(net.requests).toEqual([`POST ${GW}/graphql`, `POST ${GW}/graphql`, `POST ${GW}/graphql`]);
  });

  test("stops at maxPages and says the listing is cut", async () => {
    const net = fakeNetwork(gateway(GW, hosted(250)));
    const listing = await listItems(GW, FILTER, ALL, net.fetch, 2);
    expect(listing).toMatchObject({ pages: 2, error: "too-many-pages" });
    expect(listing.items).toHaveLength(200);
  });

  test("asks only for the blocks of the range", async () => {
    const net = fakeNetwork(gateway(GW, [...hosted(250), { ...hosted(1)[0]!, id: "pending".padEnd(43, "p"), block: null }]));
    const listing = await listItems(GW, FILTER, { min: 1100, max: 1149 }, net.fetch);
    expect(listing).toMatchObject({ pages: 1, error: null });
    expect(listing.items.map((i) => i.block?.height)).toEqual(Array.from({ length: 50 }, (_, i) => 1100 + i));
  });

  test("a gateway that ignores the range: what falls outside is dropped, and the first block past it ends the listing", async () => {
    const items = [{ ...hosted(1)[0]!, id: "pending".padEnd(43, "p"), block: null }, ...hosted(30_000)];
    const net = fakeNetwork(gateway(GW, items, { ignoreFilter: true }));

    const listing = await listItems(GW, FILTER, { min: 1010, max: 1019 }, net.fetch);

    expect(listing).toMatchObject({ pages: 1, error: null });
    expect(listing.items.map((i) => i.block?.height)).toEqual(Array.from({ length: 10 }, (_, i) => 1010 + i));
  });

  test("keeps what it read and names the failure: HTTP status, network, JSON, GraphQL", async () => {
    expect((await listItems(GW, FILTER, ALL, fakeNetwork(gateway(GW, hosted(1), { graphqlStatus: 503 })).fetch)).error).toBe("http-503");
    expect((await listItems(GW, FILTER, ALL, fakeNetwork(gateway(GW, hosted(1), { down: true })).fetch)).error).toBe("network");
    expect((await listItems(GW, FILTER, ALL, once(new Response("<html>")))).error).toBe("bad-json");
    expect((await listItems(GW, FILTER, ALL, once(json({ errors: [{ message: "too broad" }] })))).error).toBe("graphql-errors");
  });

  test("a gateway that promises more but sends nothing, or the same cursor again, is stalled", async () => {
    const empty = json({ data: { transactions: { pageInfo: { hasNextPage: true }, edges: [] } } });
    const node = hosted(1)[0]!;
    const repeat = json({
      data: {
        transactions: {
          pageInfo: { hasNextPage: true },
          edges: [{ cursor: "same", node: { ...node, owner: { key: node.owner }, recipient: "", anchor: "", data: { size: "2" } } }],
        },
      },
    });
    expect((await listItems(GW, FILTER, ALL, once(empty))).error).toBe("stalled");
    const repeated = await listItems(GW, FILTER, ALL, once(repeat));
    expect(repeated.error).toBe("stalled");
    expect(repeated.items).toHaveLength(1);
  });
});

describe("listItems on a day flooded with items (V1, WF-01)", () => {
  const RANGE: HeightRange = { min: 1000, max: 1_000_000 };
  const before = (count: number): Hosted[] => hosted(count).map((h, i) => ({ ...h, id: `early-${i}`.padEnd(43, "e"), block: { height: i, timestamp: i } }));

  test("10,000 distinct ids in the range saturate the listing: it stops there, 200 pages being only the guard", async () => {
    expect(SATURATION_ITEMS).toBe(10_000);
    expect(MAX_PAGES).toBe(200);
    const net = fakeNetwork(gateway(GW, hosted(10_050)));

    const listing = await listItems(GW, FILTER, RANGE, net.fetch);

    expect(listing).toMatchObject({ pages: 100, error: null, saturated: true, malformed: 0 });
    expect(listing.items).toHaveLength(10_000);
  });

  test("repeats and items outside the range do not count, even past 100 pages", async () => {
    const items = hosted(9_999);
    const net = fakeNetwork(gateway(GW, [...before(600), ...items, ...items.slice(0, 500)], { ignoreFilter: true }));

    const listing = await listItems(GW, FILTER, RANGE, net.fetch);

    expect(listing).toMatchObject({ pages: 111, error: null, saturated: false });
    expect(new Set(listing.items.map((i) => i.id)).size).toBe(9_999);
  });

  test("one more distinct id in the range and the listing is saturated", async () => {
    const items = hosted(10_000);
    const net = fakeNetwork(gateway(GW, [...before(600), ...items, ...items.slice(0, 500)], { ignoreFilter: true }));
    expect(await listItems(GW, FILTER, RANGE, net.fetch)).toMatchObject({ error: null, saturated: true });
  });
});

describe("fetchItemData", () => {
  test("GETs /raw/{id} and returns the bytes", async () => {
    const items = hosted(1);
    const net = fakeNetwork(gateway(GW, items));
    expect(await fetchItemData(GW, items[0]!.id, 10, net.fetch)).toEqual({ ok: true, value: utf8("{}") });
    expect(net.requests).toEqual([`GET ${GW}/raw/${items[0]!.id}`]);
  });

  test("stops reading past the cap instead of downloading a giant body", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(1024));
        if (pulled > 1000) controller.close();
      },
    });
    const fetch: Fetch = () => Promise.resolve(new Response(stream));
    expect(await fetchItemData(GW, "id", 2048, fetch)).toEqual({ ok: false, error: "too-large" });
    expect(pulled).toBeLessThan(10);
  });

  test("an answer without a body is empty data", async () => {
    expect(await fetchItemData(GW, "id", 10, () => Promise.resolve(new Response(null, { status: 200 })))).toEqual({ ok: true, value: new Uint8Array(0) });
  });

  test("names a missing item and a network failure", async () => {
    const net = fakeNetwork(gateway(GW, []));
    expect(await fetchItemData(GW, "nope", 10, net.fetch)).toEqual({ ok: false, error: "http-404" });
    expect(await fetchItemData(GW, "nope", 10, () => Promise.reject(new TypeError("fetch failed")))).toEqual({ ok: false, error: "network" });
  });
});
