import { describe, expect, test } from "bun:test";
import { base64UrlEncode, serializeReplay, utf8 } from "@baton/engine";
import { readDay, type Disagreement } from "../src/day-source";
import { honestReplay, testPlayer } from "../../verifier/test/fixtures";
import { linkOf, newGuest } from "../../verifier/test/link-fixtures";
import { CUTOFF, GW_A, GW_B, inDay, linkItem, options, outcome, rawRequests, runItem } from "./day-fixtures";
import { fakeNetwork, gateway, hostedOf } from "./fake-gateway";
import { newSigner } from "./keys";

const runs = (count: number, from: number) => Promise.all(Array.from({ length: count }, (_, i) => runItem(honestReplay(testPlayer(from + i), 30 + i))));

describe("readDay takes the union of two gateways", () => {
  test("an item only one gateway lists still counts, and the gap is reported for the caller to weigh (V3 c)", async () => {
    const [x, y] = await runs(2, 100);
    const net = fakeNetwork(gateway(GW_A, [hostedOf(x!, inDay(1))]), gateway(GW_B, [hostedOf(y!, inDay(2))]));

    const source = await readDay(options(net.fetch));

    expect(source.replays.map((r) => r.id).sort()).toEqual([x!.id, y!.id].sort());
    const expected: Disagreement[] = [
      { id: x!.id, kind: "replay", about: "listed", detail: `missing on ${GW_B}` },
      { id: y!.id, kind: "replay", about: "listed", detail: `missing on ${GW_A}` },
    ];
    expect(source.disagreements).toEqual(expected.sort((a, b) => (a.id < b.id ? -1 : 1)));
    expect(source.complete).toBe(true);
  });

  test("one gateway cannot drop the best run by calling it pending: it still counts at the other one's height, and the gap is reported (V3 a)", async () => {
    const [best, second] = await runs(2, 170);
    const net = fakeNetwork(
      gateway(GW_A, [hostedOf(best!, inDay(10)), hostedOf(second!, inDay(11))]),
      gateway(GW_B, [hostedOf(best!, null), hostedOf(second!, inDay(11))]),
    );

    const source = await readDay(options(net.fetch));

    expect(outcome(source, best!.id)).toBe("accepted");
    expect(source.replays.find((r) => r.id === best!.id)?.height).toBe(10);
    expect(source.disagreements).toEqual([{ id: best!.id, kind: "replay", about: "listed", detail: `missing on ${GW_B}` }]);
  });

  test("nor by dating it at the cutoff (V3 b)", async () => {
    const [best] = await runs(1, 175);
    const net = fakeNetwork(gateway(GW_A, [hostedOf(best!, inDay(10))]), gateway(GW_B, [hostedOf(best!, { height: 99, timestamp: CUTOFF })]));

    const source = await readDay(options(net.fetch));

    expect(source.replays.map((r) => [r.id, r.height])).toEqual([[best!.id, 10]]);
    expect(source.disagreements.map((d) => d.about)).toEqual(["block"]);
  });

  test("nor by calling the winner's link pending (V3 d)", async () => {
    const link = await linkItem(await linkOf(await newGuest(), testPlayer(820)));
    const net = fakeNetwork(gateway(GW_A, [hostedOf(link, inDay(12))]), gateway(GW_B, [hostedOf(link, null)]));

    const source = await readDay(options(net.fetch));

    expect(source.links.map((l) => l.id)).toEqual([link.id]);
    expect(source.disagreements).toEqual([{ id: link.id, kind: "link", about: "listed", detail: `missing on ${GW_B}` }]);
  });

  test("a gateway that lies about the owner is outvoted by the item's own signature", async () => {
    const [run] = await runs(1, 110);
    const liar = { ...hostedOf(run!, inDay(1)), owner: base64UrlEncode((await newSigner()).publicKey) };
    const net = fakeNetwork(gateway(GW_A, [liar]), gateway(GW_B, [hostedOf(run!, inDay(1))]));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, run!.id)).toBe("accepted");
    expect(source.disagreements).toEqual([{ id: run!.id, kind: "replay", about: "metadata", detail: `${GW_A} ${GW_B}` }]);
    expect(source.complete).toBe(true);
  });

  test("a gateway that serves other bytes is passed over for the one that serves the signed ones", async () => {
    const [run] = await runs(1, 120);
    const text = new TextDecoder().decode(run!.data);
    const tampered = { ...hostedOf(run!, inDay(1)), data: utf8(text).map((b, i) => (i === 2 ? b ^ 1 : b)) };
    const net = fakeNetwork(gateway(GW_A, [tampered]), gateway(GW_B, [hostedOf(run!, inDay(1))]));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, run!.id)).toBe("accepted");
    expect(source.replays[0]!.replay).toBe(text);
    expect(rawRequests(net.requests)).toEqual([`GET ${GW_A}/raw/${run!.id}`, `GET ${GW_B}/raw/${run!.id}`]);
  });

  test("an item whose /raw fails where it is listed is read from the other gateway, even one that skipped it", async () => {
    const [run] = await runs(1, 125);
    const net = fakeNetwork(gateway(GW_A, [{ ...hostedOf(run!, inDay(1)), data: null }]), gateway(GW_B, [hostedOf(run!, inDay(1))], { unlisted: [run!.id] }));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, run!.id)).toBe("accepted");
    expect(source.complete).toBe(true);
    expect(rawRequests(net.requests)).toEqual([`GET ${GW_A}/raw/${run!.id}`, `GET ${GW_B}/raw/${run!.id}`]);
  });

  test("an item no gateway serves stays unavailable, and the day incomplete", async () => {
    const [run] = await runs(1, 126);
    const missing = { ...hostedOf(run!, inDay(1)), data: null };
    const source = await readDay(options(fakeNetwork(gateway(GW_A, [missing]), gateway(GW_B, [missing])).fetch));
    expect(source.rejected).toEqual([{ id: run!.id, kind: "replay", reason: "unavailable", detail: "http-404" }]);
    expect(source.complete).toBe(false);
  });

  test("when the gateways place an item in two blocks, the later one counts", async () => {
    const [run] = await runs(1, 130);
    const net = fakeNetwork(gateway(GW_A, [hostedOf(run!, inDay(10, 100))]), gateway(GW_B, [hostedOf(run!, inDay(12, 400))]));

    const source = await readDay(options(net.fetch));

    expect(source.replays).toEqual([{ id: run!.id, height: 12, replay: new TextDecoder().decode(run!.data) }]);
    expect(source.disagreements).toEqual([
      { id: run!.id, kind: "replay", about: "block", detail: `${GW_A}=10@${inDay(10, 100).timestamp} ${GW_B}=12@${inDay(12, 400).timestamp}` },
    ]);
  });

  test("an item no gateway places in the day does not count", async () => {
    const [late, pending] = await runs(2, 140);
    const net = fakeNetwork(
      gateway(GW_A, [hostedOf(late!, { height: 98, timestamp: CUTOFF }), hostedOf(pending!, null)]),
      gateway(GW_B, [hostedOf(late!, { height: 99, timestamp: CUTOFF }), hostedOf(pending!, null)]),
    );

    const source = await readDay(options(net.fetch));

    expect(outcome(source, late!.id)).toBe("after-cutoff");
    expect(outcome(source, pending!.id)).toBe("absent");
    expect(source.complete).toBe(true);
  });

  test("a gateway that is down leaves the day incomplete; the other one's items still count", async () => {
    const [run] = await runs(1, 150);
    const net = fakeNetwork(gateway(GW_A, [], { down: true }), gateway(GW_B, [hostedOf(run!, inDay(1))]));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, run!.id)).toBe("accepted");
    expect(source.complete).toBe(false);
    expect(source.gateways.filter((g) => g.gateway === GW_A).map((g) => g.error)).toEqual(["network", "network"]);
    expect(source.disagreements).toEqual([]);
  });

  test("a gateway repeating an item word for word counts it once; in another block, the later one counts", async () => {
    const [same, moved] = await runs(2, 155);
    const net = fakeNetwork(
      gateway(GW_A, [hostedOf(same!, inDay(1)), hostedOf(same!, inDay(1)), hostedOf(moved!, inDay(2)), hostedOf(moved!, inDay(7))]),
      gateway(GW_B, [hostedOf(same!, inDay(1)), hostedOf(moved!, inDay(2))]),
    );

    const source = await readDay(options(net.fetch));

    expect(source.replays.map((r) => [r.id, r.height])).toEqual([[same!.id, 1], [moved!.id, 7]].sort((a, b) => (a[0]! < b[0]! ? -1 : 1)));
    expect(source.disagreements.map((d) => [d.id, d.about])).toEqual([[moved!.id, "block"]]);
  });

  test("a GraphQL error is named after its status", async () => {
    const net = fakeNetwork(gateway(GW_A, [], { graphqlStatus: 503 }), gateway(GW_B, []));
    const source = await readDay(options(net.fetch));
    expect(source.gateways[0]).toEqual({ gateway: GW_A, kind: "replay", items: 0, pages: 0, error: "http-503", saturated: false, malformed: 0 });
    expect(source.complete).toBe(false);
  });
});

describe("readDay gives the same answer every time", () => {
  test("disagreements and rejections name the gateways in the same order whatever the order given (V7)", async () => {
    const [x, moved, late] = await runs(3, 165);
    const hostedA = [hostedOf(x!, inDay(1)), hostedOf(moved!, inDay(2)), hostedOf(late!, null)];
    const hostedB = [hostedOf(moved!, inDay(5)), hostedOf(late!, { height: 99, timestamp: CUTOFF })];
    const read = (gateways: readonly string[]) => readDay(options(fakeNetwork(gateway(GW_A, hostedA, { ignoreFilter: true }), gateway(GW_B, hostedB, { ignoreFilter: true })).fetch, { gateways }));

    const ab = await read([GW_A, GW_B]);
    const ba = await read([GW_B, GW_A]);

    expect(JSON.stringify(ba)).toBe(JSON.stringify(ab));
    expect(ab.gateways.map((g) => g.gateway)).toEqual([GW_A, GW_B, GW_A, GW_B]);
  });

  test("whatever the gateway order, the page size or the order inside a block", async () => {
    const items = await runs(7, 160);
    const hosted = items.map((item, i) => hostedOf(item, inDay(1 + (i % 2))));
    const first = await readDay(options(fakeNetwork(gateway(GW_A, hosted), gateway(GW_B, hosted)).fetch));
    const again = await readDay(options(fakeNetwork(gateway(GW_A, hosted), gateway(GW_B, hosted)).fetch));
    const shuffled = await readDay(
      options(fakeNetwork(gateway(GW_A, [...hosted].reverse(), { pageSize: 2 }), gateway(GW_B, hosted, { pageSize: 3 })).fetch),
    );

    expect(JSON.stringify(again)).toBe(JSON.stringify(first));
    const swapped = await readDay(options(fakeNetwork(gateway(GW_A, hosted), gateway(GW_B, hosted)).fetch, { gateways: [GW_B, GW_A] }));
    expect(JSON.stringify(swapped)).toBe(JSON.stringify(first));
    const { gateways: _a, ...rest } = first;
    const { gateways: _b, ...restShuffled } = shuffled;
    expect(JSON.stringify(restShuffled)).toBe(JSON.stringify(rest));
    expect(first.replays.map((r) => r.id)).toEqual([...first.replays.map((r) => r.id)].sort());
    expect(first.replays.map((r) => r.replay)).toContain(serializeReplay(honestReplay(testPlayer(160), 30)));
  });
});
