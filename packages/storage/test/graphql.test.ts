import { describe, expect, test } from "bun:test";
import { BLOCK_QUERY, blockRequest, DAY_QUERY, PAGE_SIZE, pageRequest, parseBlock, parsePage, type ListedItem } from "../src/graphql";
import arweaveNet from "./fixtures/recorded-arweave-net.json";
import turboGateway from "./fixtures/recorded-turbo-gateway.json";

const RECORDED: ListedItem = {
  id: "-KEtxJ3lYZcjzqg7f2AJqdF9WWB6oY1PaqOANpVwyqM",
  signature: "sAB0AqyBg1Ns5EtUB6GwLzRccaWTb5eYkoAFi5PVdmSnmIa6irGqkixEmkyDBpmaGRJftHiocaI2gVr5P4uIAA",
  owner: "wwUGmayCk4lgCNcfX4F89TmkDZtK724vzr3HPdYG0_M",
  recipient: "",
  anchor: "",
  tags: [
    { name: "Content-Type", value: "image/webp" },
    { name: "App-Name", value: "Pusk" },
  ],
  size: 5642,
  block: { height: 2_057_916, timestamp: 1_796_673_353 },
};

type Json = Record<string, unknown>;
const page = (node: Json, pageInfo: Json = { hasNextPage: false }): Json => ({
  data: { transactions: { pageInfo, edges: [{ cursor: "c1", node }] } },
});
const goodNode = (): Json => JSON.parse(JSON.stringify(arweaveNet.data.transactions.edges[0]!.node)) as Json;

describe("parsePage on answers recorded from both gateways on 2026-12-08", () => {
  test("reads the same item from arweave.net and turbo-gateway.com, whose owner addresses disagree", () => {
    const a = parsePage(arweaveNet);
    const t = parsePage(turboGateway);
    expect(arweaveNet.data.transactions.edges[0]!.node.owner.address).not.toBe(turboGateway.data.transactions.edges[0]!.node.owner.address);
    expect(a).toEqual({ ok: true, value: { items: [RECORDED], cursor: arweaveNet.data.transactions.edges[0]!.cursor, hasNextPage: false, malformed: 0, malformedIds: [] } });
    expect(t.ok && t.value.items).toEqual([RECORDED]);
  });
});

describe("parsePage", () => {
  test("keeps a pending item with a null block", () => {
    const parsed = parsePage(page({ ...goodNode(), block: null }));
    expect(parsed.ok && parsed.value.items[0]!.block).toBeNull();
  });

  test("an empty last page has no cursor", () => {
    expect(parsePage({ data: { transactions: { pageInfo: { hasNextPage: false }, edges: [] } } })).toEqual({
      ok: true,
      value: { items: [], cursor: null, hasNextPage: false, malformed: 0, malformedIds: [] },
    });
  });

  test("reports GraphQL errors", () => {
    expect(parsePage({ errors: [{ message: "Cannot query field" }] })).toEqual({ ok: false, error: "graphql-errors" });
  });

  test("refuses a page it cannot follow", () => {
    const broken: readonly unknown[] = [
      null,
      { data: null },
      { data: { transactions: { edges: [] } } },
      { data: { transactions: { pageInfo: { hasNextPage: "no" }, edges: [] } } },
      { data: { transactions: { pageInfo: { hasNextPage: false }, edges: [{ node: goodNode() }] } } },
      { data: { transactions: { pageInfo: { hasNextPage: false }, edges: [null] } } },
    ];
    for (const value of broken) expect(parsePage(value)).toEqual({ ok: false, error: "bad-shape" });
  });

  test("sets aside a node it cannot read, counts it, keeps its id and keeps following the cursor", () => {
    const malformed: readonly Json[] = [
      { ...goodNode(), signature: "not base64url!" },
      { ...goodNode(), owner: { address: "x" } },
      { ...goodNode(), data: { size: "12.5" } },
      { ...goodNode(), data: { size: "-1" } },
      { ...goodNode(), tags: [{ name: "a" }] },
      { ...goodNode(), block: { height: 1.5, timestamp: 1 } },
      { ...goodNode(), block: { height: 1 } },
      { ...goodNode(), recipient: null },
      { ...goodNode(), anchor: 3 },
    ];
    for (const node of malformed) {
      expect(parsePage(page(node, { hasNextPage: true }))).toEqual({ ok: true, value: { items: [], cursor: "c1", hasNextPage: true, malformed: 1, malformedIds: [RECORDED.id] } });
    }
  });

  test("a node whose id itself does not read is counted without an id (STORAGE-VERIFIER-03)", () => {
    for (const id of ["short", 42, null, `${RECORDED.id.slice(0, 42)}=`]) {
      expect(parsePage(page({ ...goodNode(), id }))).toEqual({ ok: true, value: { items: [], cursor: "c1", hasNextPage: false, malformed: 1, malformedIds: [] } });
    }
    expect(parsePage({ data: { transactions: { pageInfo: { hasNextPage: false }, edges: [{ cursor: "c1", node: null }] } } })).toEqual({
      ok: true,
      value: { items: [], cursor: "c1", hasNextPage: false, malformed: 1, malformedIds: [] },
    });
  });

  test("one malformed node among 99 good ones leaves the 99 (V1)", () => {
    const edges = Array.from({ length: 100 }, (_, i) => ({ cursor: `c${i}`, node: i === 42 ? { ...goodNode(), block: "soon" } : goodNode() }));
    const parsed = parsePage({ data: { transactions: { pageInfo: { hasNextPage: true }, edges } } });
    expect(parsed.ok && { count: parsed.value.items.length, cursor: parsed.value.cursor, malformed: parsed.value.malformed }).toEqual({ count: 99, cursor: "c99", malformed: 1 });
  });

  test("reads a numeric size as well as the usual string", () => {
    const parsed = parsePage(page({ ...goodNode(), data: { size: 5642 } }));
    expect(parsed.ok && parsed.value.items[0]!.size).toBe(5642);
  });
});

describe("pageRequest", () => {
  test("asks for 100 items by height inside a block range, the tags, range and cursor as variables, and never the owner address", () => {
    const tags = [{ name: "App-Name", values: ["baton"] }];
    const body = JSON.parse(pageRequest(tags, "c1", { min: 5, max: 9 })) as { query: string; variables: unknown };
    expect(PAGE_SIZE).toBe(100);
    expect(body.query).toBe(DAY_QUERY);
    expect(body.query).toContain("first: 100");
    expect(body.query).toContain("sort: HEIGHT_ASC");
    expect(body.query).toContain("$block: BlockFilter");
    expect(body.query).toContain("block: $block");
    expect(body.query).toContain("owner { key }");
    expect(body.query).not.toContain("address");
    expect(body.variables).toEqual({ tags, after: "c1", block: { min: 5, max: 9 } });
  });
});

describe("blockRequest and parseBlock", () => {
  test("asks for one block: the tip with no height, else the block at that height", () => {
    const tip = JSON.parse(blockRequest(null)) as { query: string; variables: unknown };
    expect(tip.query).toBe(BLOCK_QUERY);
    expect(tip.query).toContain("blocks(first: 1, height: {min: $min, max: $max})");
    expect(tip.variables).toEqual({ min: null, max: null });
    expect((JSON.parse(blockRequest(2_058_300)) as { variables: unknown }).variables).toEqual({ min: 2_058_300, max: 2_058_300 });
  });

  test("reads the answer both gateways gave on 2026-12-08, and an empty one as no block", () => {
    const recorded = { data: { blocks: { edges: [{ node: { height: 2_058_300, timestamp: 1_796_720_424 } }] } } };
    expect(parseBlock(recorded)).toEqual({ ok: true, value: { height: 2_058_300, timestamp: 1_796_720_424 } });
    expect(parseBlock({ data: { blocks: { edges: [] } } })).toEqual({ ok: true, value: null });
  });

  test("names GraphQL errors and refuses any other shape", () => {
    expect(parseBlock({ data: null, errors: [{ message: "null_value" }] })).toEqual({ ok: false, error: "graphql-errors" });
    const broken: readonly unknown[] = [
      null,
      { data: { blocks: {} } },
      { data: { blocks: { edges: [{ node: { height: 1.5, timestamp: 1 } }] } } },
      { data: { blocks: { edges: [{ node: { height: 1 } }] } } },
      { data: { blocks: { edges: [{ node: { height: 1, timestamp: 1 } }, { node: { height: 2, timestamp: 2 } }] } } },
    ];
    for (const value of broken) expect(parseBlock(value)).toEqual({ ok: false, error: "bad-shape" });
  });
});
