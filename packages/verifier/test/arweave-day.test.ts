import { beforeAll, describe, expect, test } from "bun:test";
import { base64UrlEncode, serializeLink, serializeReplay, type Replay } from "@baton/engine";
import { readDay, type DaySource } from "@baton/storage";
import { arweaveReport, replayCheck } from "../src/cli-arweave";
import { settleDay, type DaySettlement } from "../src/settle";
import { DAY, honestReplay, offCurvePlayer, opts, registry, testPlayer } from "./fixtures";
import { linkOf, newGuest } from "./link-fixtures";
import { badPow, CUTOFF, forgeItem, GW_A, GW_B, inDay, options, otherOwner, runItem } from "../../storage/test/day-fixtures";
import { fakeNetwork, gateway, hostedOf, type Hosted } from "../../storage/test/fake-gateway";
import { newSigner } from "../../storage/test/keys";

const HONEST = 899;
const PER_KIND = 10;
const WALLET = testPlayer(900_000);
const EVERYTHING = { ...opts, limit: 1000, maxReplays: 2000 };

type Expected =
  | "tag-mismatch"
  | "invalid-player"
  | "bad-pow"
  | "after-cutoff"
  | "score-mismatch"
  | "state-hash-mismatch"
  | "duplicate-content"
  | "too-large"
  | "bad-signature";

interface Day {
  readonly hosted: readonly Hosted[];
  readonly winner: Replay;
  readonly winnerId: string;
  readonly bestHonestScore: number;
  readonly honestIds: ReadonlySet<string>;
  readonly forged: ReadonlyMap<string, Expected>;
}

const flipHash = (hash: string): string => `${hash.startsWith("0") ? "1" : "0"}${hash.slice(1)}`;

// Ten forgeries of each kind of the plan, all late in the day. `r` is a run of the forger's own;
// `copied` is an honest run of the day, reposted under a new item.
async function forgeriesFor(r: Replay, copied: Replay, i: number): Promise<readonly (readonly [Hosted, Expected])[]> {
  const signer = await newSigner();
  const text = serializeReplay(r);
  const at = inDay(600 + i, 50_000 + i);
  const stolen = await runItem(r);
  return [
    [hostedOf(await forgeItem({ kind: "replay", data: serializeReplay({ ...r, day: DAY + 1 }), day: DAY }), at), "tag-mismatch"],
    [hostedOf(await forgeItem({ kind: "replay", data: text, game: "snake" }), at), "tag-mismatch"],
    [hostedOf(await runItem({ ...r, player: offCurvePlayer(i) }), at), "invalid-player"],
    [hostedOf(await forgeItem({ kind: "replay", data: text, signer, tweak: badPow(text, signer) }), at), "bad-pow"],
    [hostedOf(await runItem(r), { height: 900 + i, timestamp: CUTOFF + i }), "after-cutoff"],
    [hostedOf(await runItem({ ...r, score: 100 }), at), "score-mismatch"],
    [hostedOf(await runItem({ ...r, stateHash: flipHash(r.stateHash) }), at), "state-hash-mismatch"],
    [hostedOf(await runItem(copied), at), "duplicate-content"],
    [hostedOf(await forgeItem({ kind: "replay", data: "x".repeat(70_000) }), at), "too-large"],
    [{ ...hostedOf(stolen, at), owner: base64UrlEncode(await otherOwner(stolen, true)) }, "bad-signature"],
  ];
}

async function buildDay(): Promise<Day> {
  const guest = await newGuest();
  const winner = honestReplay(guest.key, 100, 1);
  const runs = Array.from({ length: HONEST }, (_, i) => honestReplay(testPlayer(i), 20 + ((i * 7) % 71)));
  const honestItems = await Promise.all(runs.map((r) => runItem(r)));
  const winnerItem = await runItem(winner);
  const forged: (readonly [Hosted, Expected])[] = [];
  for (let i = 0; i < PER_KIND; i++) forged.push(...(await forgeriesFor(honestReplay(testPlayer(5000 + i), 40), runs[100 + i]!, i)));
  const link = await forgeItem({ kind: "link", data: serializeLink(await linkOf(guest, WALLET)) });
  return {
    hosted: [
      ...honestItems.map((item, i) => hostedOf(item, inDay(1 + (i % 500), i))),
      hostedOf(winnerItem, inDay(250, 25_000)),
      ...forged.map(([h]) => h),
      hostedOf(link, inDay(300)),
    ],
    winner,
    winnerId: winnerItem.id,
    bestHonestScore: Math.max(...runs.map((r) => r.score)),
    honestIds: new Set([...honestItems.map((i) => i.id), winnerItem.id]),
    forged: new Map(forged.map(([h, e]) => [h.id, e])),
  };
}

const runCount = (day: Day): number => day.hosted.length - 1;

describe("a synthetic day of 1,000 runs read from two gateways, 100 of them forged", () => {
  let day: Day;
  let source: DaySource;
  let settled: DaySettlement;

  beforeAll(async () => {
    day = await buildDay();
    const net = fakeNetwork(gateway(GW_A, day.hosted), gateway(GW_B, [...day.hosted].reverse(), { pageSize: 70 }));
    source = await readDay(options(net.fetch));
    settled = await settleDay(source.replays, source.links, registry, EVERYTHING);
  }, 120_000);

  test("has 1,000 runs, 900 honest and 100 forged, ten of each kind, and the winner is planted", () => {
    expect(runCount(day)).toBe(1000);
    expect(day.honestIds.size).toBe(900);
    expect(day.forged.size).toBe(100);
    expect(day.winner.score).toBeGreaterThan(day.bestHonestScore);
  });

  test("the planted winner comes out on top and is paid to its wallet", () => {
    expect(settled.winner).toMatchObject({ id: day.winnerId, player: day.winner.player, score: day.winner.score, wallet: WALLET });
    expect(settled.payable).toMatchObject({ id: day.winnerId, wallet: WALLET });
    expect(source.complete).toBe(true);
    expect(source.disagreements).toEqual([]);
  });

  test("every forged run is rejected for the reason of its kind, and no honest run is", () => {
    const reasons = new Map<string, string>([
      ...source.rejected.filter((r) => r.kind === "replay").map((r): [string, string] => [r.id, r.reason]),
      ...settled.rejected.map((r): [string, string] => [r.id, r.reason]),
    ]);
    for (const [id, expected] of day.forged) expect({ id, reason: reasons.get(id) }).toEqual({ id, reason: expected });
    for (const id of day.honestIds) expect(reasons.has(id)).toBe(false);
    expect(settled.ranking.some((entry) => day.forged.has(entry.id))).toBe(false);
  });

  test("ranks all 900 honest runs", () => {
    expect(settled.ranking).toHaveLength(900);
  });

  test("the default limits pick the same winner with far fewer replays", async () => {
    const quick = await settleDay(source.replays, source.links, registry, opts);
    expect(quick.payable).toMatchObject({ id: day.winnerId, wallet: WALLET });
    expect(quick.replays).toBeLessThan(50);
  });

  test("the report is the same bytes on a second read with other pages", async () => {
    const again = await readDay(options(fakeNetwork(gateway(GW_A, day.hosted, { pageSize: 30 }), gateway(GW_B, day.hosted)).fetch));
    const settledAgain = await settleDay(again.replays, again.links, registry, EVERYTHING);
    const withoutPages = (report: ReturnType<typeof arweaveReport>) => JSON.stringify({ ...report, source: { ...report.source, gateways: [] } });
    const check = replayCheck(registry, opts.appSalt);
    expect(withoutPages(arweaveReport(again, settledAgain, check))).toBe(withoutPages(arweaveReport(source, settled, check)));
  });
});
