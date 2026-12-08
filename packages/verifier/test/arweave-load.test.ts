import { describe, expect, test } from "bun:test";
import { serializeLink, serializeReplay } from "@baton/engine";
import { DEFAULT_GATEWAYS, readDay, SATURATION_ITEMS, type SignedItem } from "@baton/storage";
import { toyGame } from "../../engine/src/testing/toy-game";
import { arweaveReport, replayCheck } from "../src/cli-arweave";
import { settleDay } from "../src/settle";
import { honestReplay, opts, registry, testPlayer } from "./fixtures";
import { linkOf, newGuest } from "./link-fixtures";
import { forgeItem, inDay, options } from "../../storage/test/day-fixtures";
import { fakeNetwork, gateway, hostedOf } from "../../storage/test/fake-gateway";
import { newSigner } from "../../storage/test/keys";

const [TURBO_GW, ARWEAVE_GW] = DEFAULT_GATEWAYS as [string, string];
const JOB_SECONDS = 45 * 60;
const ITEMS = SATURATION_ITEMS - 1;
// A GitHub runner is assumed three times slower than the machine that runs the tests.
const RUNNER_SLOWDOWN = 3;

// The slowest answers seen on 2026-12-08, read only, 128 /raw per gateway at 8 then 32 at a time:
// a GraphQL page takes 4.5 s on arweave.net and 0.2 s on turbo-gateway.com, a /raw 0.72 s on
// arweave.net and 5.5 s on turbo-gateway.com.
const SECONDS: Readonly<Record<string, { readonly graphql: number; readonly raw: number }>> = {
  [ARWEAVE_GW]: { graphql: 4.5, raw: 0.72 },
  [TURBO_GW]: { graphql: 0.2, raw: 5.5 },
};

const originOf = (request: string): string => new URL(request.split(" ")[1]!).origin;
const count = (requests: readonly string[], prefix: string, origin: string): number =>
  requests.filter((r) => r.startsWith(prefix) && originOf(r) === origin).length;

// 9,998 claims of the top score that fail their replay, so every one is replayed, plus one honest linked run.
async function floodedDay(): Promise<{ readonly items: readonly SignedItem[]; readonly honestId: string }> {
  const signer = await newSigner();
  const base = honestReplay(testPlayer(40_000), 30);
  const forged = await Promise.all(
    Array.from({ length: ITEMS - 1 }, (_, i) => forgeItem({ kind: "replay", data: serializeReplay({ ...base, player: testPlayer(40_001 + i), score: toyGame.maxScore }), signer })),
  );
  const guest = await newGuest();
  const honest = await forgeItem({ kind: "replay", data: serializeReplay(honestReplay(guest.key, 60)), signer });
  const link = await forgeItem({ kind: "link", data: serializeLink(await linkOf(guest, testPlayer(39_999))), signer });
  return { items: [...forged, honest, link], honestId: honest.id };
}

describe("a day of 9,999 runs with a valid proof of work on both gateways (V1)", () => {
  test("is read and settled well within the 45 minutes of the job, at the slowest latencies measured", async () => {
    const { items, honestId } = await floodedDay();
    const hosted = items.map((item, i) => hostedOf(item, inDay(1 + (i % 700))));
    const net = fakeNetwork(gateway(TURBO_GW, hosted), gateway(ARWEAVE_GW, [...hosted].reverse()));
    let inFlight = 0;
    let peak = 0;
    const fetch: typeof net.fetch = async (url, init) => {
      if (init?.method === "POST") return net.fetch(url, init);
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 0));
      inFlight -= 1;
      return net.fetch(url, init);
    };

    const started = performance.now();
    const source = await readDay(options(fetch, { gateways: DEFAULT_GATEWAYS }));
    const settled = await settleDay(source.replays, source.links, registry, opts);
    const cpu = (performance.now() - started) / 1000;

    expect(arweaveReport(source, settled, replayCheck(registry, opts.appSalt)).payable?.id).toBe(honestId);
    expect(source).toMatchObject({ saturated: false, complete: true });
    expect(settled.replays).toBe(ITEMS);
    const listing = Math.max(...DEFAULT_GATEWAYS.map((g) => count(net.requests, "POST ", g) * SECONDS[g]!.graphql));
    const downloads = DEFAULT_GATEWAYS.reduce((sum, g) => sum + count(net.requests, "GET ", g) * SECONDS[g]!.raw, 0) / peak;
    expect(peak).toBeGreaterThanOrEqual(32);
    expect(cpu * RUNNER_SLOWDOWN + listing + downloads).toBeLessThan(JOB_SECONDS);
  }, 300_000);
});
