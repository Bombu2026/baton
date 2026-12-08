import { describe, expect, test } from "bun:test";
import { readDay } from "../src/day-source";
import { honestReplay, testPlayer } from "../../verifier/test/fixtures";
import { GW_A, GW_B, inDay, options, outcome, runItem } from "./day-fixtures";
import { fakeNetwork, gateway, hostedOf, type GraphqlNode, type Hosted } from "./fake-gateway";

// Padded standard base64 instead of base64url: a drift that still fits the GraphQL schema of both gateways.
const standardSignature = (node: GraphqlNode): GraphqlNode => ({ ...node, signature: `${String(node.signature).replace(/-/g, "+").replace(/_/g, "/")}==` });
const only = (id: string, change: (node: GraphqlNode) => GraphqlNode) => (node: GraphqlNode): GraphqlNode => (node.id === id ? change(node) : node);

async function day(): Promise<{ readonly hosted: readonly Hosted[]; readonly ids: readonly string[] }> {
  const items = await Promise.all([runItem(honestReplay(testPlayer(700), 40)), runItem(honestReplay(testPlayer(701), 50))]);
  return { hosted: items.map((item, i) => hostedOf(item, inDay(1 + i))), ids: items.map((item) => item.id) };
}

describe("readDay on nodes a gateway serves in a shape it cannot read (STORAGE-VERIFIER-03)", () => {
  test("D. a drift on both gateways: the day is incomplete and each id listed but read by none is named", async () => {
    const { hosted, ids } = await day();
    const net = fakeNetwork(gateway(GW_A, hosted, { drift: standardSignature }), gateway(GW_B, hosted, { drift: standardSignature }));

    const source = await readDay(options(net.fetch));

    expect(source.replays).toEqual([]);
    expect(source.rejected).toEqual([...ids].sort().map((id) => ({ id, kind: "replay", reason: "unreadable", detail: `${GW_A} ${GW_B}` })));
    expect(source.complete).toBe(false);
  });

  test("a node one gateway cannot read is read from the other: the gap is reported and the day stays complete", async () => {
    const { hosted, ids } = await day();
    const net = fakeNetwork(gateway(GW_A, hosted, { drift: only(ids[0]!, standardSignature) }), gateway(GW_B, hosted));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, ids[0]!)).toBe("accepted");
    expect(source.disagreements).toEqual([{ id: ids[0]!, kind: "replay", about: "listed", detail: `missing on ${GW_A}` }]);
    expect(source.complete).toBe(true);
  });

  test("a node whose id does not read cannot be matched with any other: the day is incomplete", async () => {
    const { hosted, ids } = await day();
    const net = fakeNetwork(gateway(GW_A, hosted, { drift: only(ids[0]!, (node) => ({ ...node, id: "short" })) }), gateway(GW_B, hosted));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, ids[0]!)).toBe("accepted");
    expect(source.gateways.find((g) => g.gateway === GW_A && g.kind === "replay")?.malformed).toBe(1);
    expect(source.complete).toBe(false);
  });
});
