import { describe, expect, test } from "bun:test";
import { base64UrlEncode, serializeLink, serializeReplay, utf8 } from "@baton/engine";
import { TAG } from "../src/deposit-tags";
import { readDay } from "../src/day-source";
import { findNonce, powSeed } from "../src/pow";
import { DAY, honestReplay, offCurvePlayer, testPlayer } from "../../verifier/test/fixtures";
import { linkOf, newGuest } from "../../verifier/test/link-fixtures";
import {
  badPow,
  CUTOFF,
  forgeItem,
  GW_A,
  GW_B,
  inDay,
  linkItem,
  LOW_BITS,
  options,
  otherOwner,
  outcome,
  rawRequests,
  runItem,
  setTag,
  START,
} from "./day-fixtures";
import { fakeNetwork, gateway, hostedOf, type Hosted } from "./fake-gateway";
import { newSigner, noEd25519 } from "./keys";

const both = (...hosted: Hosted[]) => fakeNetwork(gateway(GW_A, hosted), gateway(GW_B, hosted));

describe("readDay on what an honest browser deposits", () => {
  test("hands over the run and the link as deposited, with their block height", async () => {
    const replay = honestReplay(testPlayer(1), 70);
    const link = await linkOf(await newGuest(), testPlayer(800));
    const run = await runItem(replay);
    const linked = await linkItem(link);
    const net = both(hostedOf(run, inDay(10)), hostedOf(linked, inDay(12)));

    const source = await readDay(options(net.fetch));

    expect(source.replays).toEqual([{ id: run.id, height: 10, replay: serializeReplay(replay) }]);
    expect(source.links).toEqual([{ id: linked.id, height: 12, link: serializeLink(link) }]);
    expect(source).toMatchObject({ day: DAY, network: "devnet", rejected: [], disagreements: [], saturated: false, complete: true });
    expect(source.gateways).toEqual([
      { gateway: GW_A, kind: "replay", items: 1, pages: 1, error: null, saturated: false, malformed: 0 },
      { gateway: GW_B, kind: "replay", items: 1, pages: 1, error: null, saturated: false, malformed: 0 },
      { gateway: GW_A, kind: "link", items: 1, pages: 1, error: null, saturated: false, malformed: 0 },
      { gateway: GW_B, kind: "link", items: 1, pages: 1, error: null, saturated: false, malformed: 0 },
    ]);
  });

  test("downloads up to 32 items at a time", async () => {
    const items = await Promise.all(Array.from({ length: 70 }, (_, i) => runItem(honestReplay(testPlayer(300 + i), 30))));
    const net = both(...items.map((item, i) => hostedOf(item, inDay(1 + i))));
    let inFlight = 0;
    let peak = 0;
    const slow: typeof net.fetch = async (url, init) => {
      if (init?.method === "POST") return net.fetch(url, init);
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return net.fetch(url, init);
    };

    const source = await readDay(options(slow));

    expect(source.replays).toHaveLength(70);
    expect(peak).toBe(32);
  });

  test("downloads each accepted item once, from the first gateway that lists it", async () => {
    const run = await runItem(honestReplay(testPlayer(2), 50));
    const net = both(hostedOf(run, inDay(3)));
    await readDay(options(net.fetch));
    expect(rawRequests(net.requests)).toEqual([`GET ${GW_A}/raw/${run.id}`]);
  });
});

describe("readDay checks the listing before any download", () => {
  test("a day tag for another day, a network or a type that was not asked: a gateway ignoring the filter", async () => {
    const replay = honestReplay(testPlayer(3), 50);
    const wrongDay = await forgeItem({ kind: "replay", data: serializeReplay({ ...replay, day: DAY - 1 }), day: DAY - 1 });
    const wrongNetwork = await forgeItem({ kind: "replay", data: serializeReplay(replay), network: "mainnet" });
    const broken = await forgeItem({ kind: "replay", data: serializeReplay(replay), tweak: (tags) => tags.slice(1) });
    const hosted = [wrongDay, wrongNetwork, broken].map((item) => hostedOf(item, inDay(5)));
    const net = fakeNetwork(gateway(GW_A, hosted, { ignoreFilter: true }), gateway(GW_B, hosted, { ignoreFilter: true }));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, wrongDay.id, "replay")).toBe("wrong-day");
    expect(outcome(source, wrongNetwork.id, "replay")).toBe("wrong-network");
    expect(outcome(source, wrongDay.id, "link")).toBe("wrong-kind");
    expect(source.rejected.find((r) => r.id === broken.id)).toMatchObject({ reason: "bad-tags", detail: "tag-names" });
    expect(rawRequests(net.requests)).toEqual([]);
  });

  test("a giant run is refused on its declared size, a false proof of work on its tags", async () => {
    const signer = await newSigner();
    const text = serializeReplay(honestReplay(testPlayer(4), 50));
    const giant = await forgeItem({ kind: "replay", data: "x".repeat(70_000) });
    const lazy = await forgeItem({ kind: "replay", data: text, signer, tweak: badPow(text, signer) });
    const net = both(hostedOf(giant, inDay(5)), hostedOf(lazy, inDay(6)));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, giant.id)).toBe("too-large");
    expect(outcome(source, lazy.id)).toBe("bad-pow");
    expect(rawRequests(net.requests)).toEqual([]);
  });

  test("only a block of the day counts: pending is not even listed, before it opens and from the cutoff on are refused", async () => {
    const items = await Promise.all([5, 6, 7, 8, 9].map((i) => runItem(honestReplay(testPlayer(10 + i), 50))));
    const blocks = [null, { height: 1, timestamp: START - 1 }, { height: 2, timestamp: CUTOFF - 1 }, { height: 3, timestamp: CUTOFF }, { height: 4, timestamp: CUTOFF + 3600 }];
    const net = both(...items.map((item, i) => hostedOf(item, blocks[i]!)));

    const source = await readDay(options(net.fetch));

    expect(items.map((item) => outcome(source, item.id))).toEqual(["absent", "before-day", "accepted", "after-cutoff", "after-cutoff"]);
    expect(rawRequests(net.requests)).toEqual([`GET ${GW_A}/raw/${items[2]!.id}`]);
  });

  test("an anchor, a target or an id that is not the hash of the signature", async () => {
    const [a, b, c] = await Promise.all([20, 21, 22].map((i) => runItem(honestReplay(testPlayer(i), 50))));
    const net = both(
      { ...hostedOf(a!, inDay(1)), anchor: "x".repeat(43) },
      { ...hostedOf(b!, inDay(1)), recipient: "y".repeat(43) },
      { ...hostedOf(c!, inDay(1)), id: c!.id.replace(/^./, (ch) => (ch === "A" ? "B" : "A")) },
    );

    const source = await readDay(options(net.fetch));

    expect(outcome(source, a!.id)).toBe("unsupported-item");
    expect(outcome(source, b!.id)).toBe("unsupported-item");
    expect(source.rejected.map((r) => r.reason)).toContain("id-mismatch");
    expect(rawRequests(net.requests)).toEqual([]);
  });
});

describe("readDay checks the data against the signature, never the gateway's word", () => {
  test("an owner key the gateway announces but that did not sign the item (E7)", async () => {
    const run = await runItem(honestReplay(testPlayer(30), 50));
    const net = both({ ...hostedOf(run, inDay(1)), owner: base64UrlEncode(await otherOwner(run, true)) });

    expect(outcome(await readDay(options(net.fetch)), run.id)).toBe("bad-signature");
  });

  test("an owner swapped without redoing the work fails the proof of work, before any download", async () => {
    const run = await runItem(honestReplay(testPlayer(36), 50));
    const net = both({ ...hostedOf(run, inDay(1)), owner: base64UrlEncode(await otherOwner(run, false)) });
    expect(outcome(await readDay(options(net.fetch)), run.id)).toBe("bad-pow");
    expect(rawRequests(net.requests)).toEqual([]);
  });

  test("a tag the gateway changed after signing is a bad signature; another signature under the id, an id mismatch", async () => {
    const [run, other] = await Promise.all([31, 35].map((i) => runItem(honestReplay(testPlayer(i), 50))));
    const retagged = { ...hostedOf(run!, inDay(1)), tags: setTag(TAG.game, "snake")(run!.tags) };
    const resigned = { ...hostedOf(other!, inDay(1)), signature: base64UrlEncode(run!.signature) };

    const source = await readDay(options(both(retagged, resigned).fetch));

    expect(outcome(source, run!.id)).toBe("bad-signature");
    expect(outcome(source, other!.id)).toBe("id-mismatch");
  });

  test("bytes that are not the signed ones: other bytes of the same size, a longer body, a lying digest tag", async () => {
    const replay = honestReplay(testPlayer(32), 50);
    const text = serializeReplay(replay);
    const swapped = await runItem(replay);
    const longer = await runItem(honestReplay(testPlayer(33), 50));
    const signer = await newSigner();
    const nonce = String(findNonce(powSeed(new Uint8Array(32), signer.publicKey), LOW_BITS));
    const liar = await forgeItem({ kind: "replay", data: text, signer, tweak: (tags) => setTag(TAG.nonce, nonce)(setTag(TAG.digest, "0".repeat(64))(tags)) });
    const flipped = text.replace(replay.stateHash, `${replay.stateHash.startsWith("0") ? "1" : "0"}${replay.stateHash.slice(1)}`);
    const net = both(
      { ...hostedOf(swapped, inDay(1)), data: utf8(flipped) },
      { ...hostedOf(longer, inDay(2)), data: utf8(`${new TextDecoder().decode(longer.data)} `) },
      hostedOf(liar, inDay(3)),
    );

    const source = await readDay(options(net.fetch));

    expect(outcome(source, swapped.id)).toBe("digest-mismatch");
    expect(outcome(source, longer.id)).toBe("size-mismatch");
    expect(outcome(source, liar.id)).toBe("digest-mismatch");
  });

  test("data no gateway serves leaves the day incomplete", async () => {
    const run = await runItem(honestReplay(testPlayer(34), 50));
    const source = await readDay(options(both({ ...hostedOf(run, inDay(1)), data: null }).fetch));
    expect(outcome(source, run.id)).toBe("unavailable");
    expect(source.complete).toBe(false);
  });
});

describe("readDay reads the content and compares it with the tags", () => {
  test("bytes that are not UTF-8, text that is not the canonical run, a link filed as a run", async () => {
    const replay = honestReplay(testPlayer(40), 50);
    const link = await linkOf(await newGuest(), testPlayer(801));
    const binary = await forgeItem({ kind: "replay", data: Uint8Array.of(0x7b, 0xff, 0x7d) });
    const spaced = await forgeItem({ kind: "replay", data: serializeReplay(replay).replace(",", ", ") });
    const misfiled = await forgeItem({ kind: "replay", data: serializeLink(link) });
    const net = both(...[binary, spaced, misfiled].map((item) => hostedOf(item, inDay(1))));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, binary.id)).toBe("bad-encoding");
    expect(outcome(source, spaced.id)).toBe("parse-non-canonical");
    expect(outcome(source, misfiled.id)).toBe("parse-unknown-field");
  });

  test("a run filed as a link, and a link filed twice", async () => {
    const link = await linkOf(await newGuest(), testPlayer(803));
    const misfiled = await forgeItem({ kind: "link", data: serializeReplay(honestReplay(testPlayer(44), 50)) });
    const first = await linkItem(link);
    const again = await linkItem(link);
    const net = both(hostedOf(misfiled, inDay(1)), hostedOf(first, inDay(2)), hostedOf(again, inDay(3)));

    const source = await readDay(options(net.fetch));

    expect(outcome(source, misfiled.id)).toBe("parse-unknown-field");
    expect(source.links.map((l) => l.id)).toEqual([first.id]);
    expect(source.rejected.find((r) => r.id === again.id)).toEqual({ id: again.id, kind: "link", reason: "duplicate-content", detail: first.id });
  });

  test("a lying tag: game or day that the run does not say", async () => {
    const replay = honestReplay(testPlayer(41), 50);
    const text = serializeReplay(replay);
    const game = await forgeItem({ kind: "replay", data: text, game: "snake" });
    const day = await forgeItem({ kind: "replay", data: serializeReplay({ ...replay, day: DAY + 1 }) });
    const link = await linkOf(await newGuest(), testPlayer(802), DAY + 1);
    const linkDay = await forgeItem({ kind: "link", data: serializeLink(link) });
    const net = both(...[game, day, linkDay].map((item) => hostedOf(item, inDay(1))));

    const source = await readDay(options(net.fetch));

    expect([game, day, linkDay].map((item) => outcome(source, item.id))).toEqual(["tag-mismatch", "tag-mismatch", "tag-mismatch"]);
  });

  test("a run under a key off the curve is refused before any replay", async () => {
    const replay = honestReplay(testPlayer(42), 50);
    const item = await runItem({ ...replay, player: offCurvePlayer(1) });
    const source = await readDay(options(both(hostedOf(item, inDay(1))).fetch));
    expect(source.rejected).toEqual([{ id: item.id, kind: "replay", reason: "invalid-player", detail: "off-curve" }]);
  });

  test("the same run filed twice: the older item stays, the other is a duplicate", async () => {
    const replay = honestReplay(testPlayer(43), 50);
    const first = await runItem(replay);
    const again = await runItem(replay);
    const net = both(hostedOf(first, inDay(5)), hostedOf(again, inDay(9)));

    const source = await readDay(options(net.fetch));

    expect(source.replays.map((r) => r.id)).toEqual([first.id]);
    expect(source.rejected).toEqual([{ id: again.id, kind: "replay", reason: "duplicate-content", detail: first.id }]);
  });
});

describe("readDay needs Ed25519", () => {
  test("throws where Web Crypto cannot verify Ed25519 rather than accept or refuse everything", async () => {
    await expect(readDay(options(both().fetch, { subtle: noEd25519 }))).rejects.toThrow("Ed25519");
  });
});
