import { beforeAll, describe, expect, test } from "bun:test";
import { serializeReplay, type Replay } from "@baton/engine";
import { readDay, type DaySource, type Disagreement, type SignedItem } from "@baton/storage";
import { arweaveExitCode, arweaveReport, contestedDisagreements, replayCheck, type ArweaveReport, type RunCheck } from "../src/cli-arweave";
import { settleDay, type DaySettlement } from "../src/settle";
import { tapOpts, tapRegistry, tapReplay, testPlayer } from "./fixtures";
import { linkOf, newGuest, type TestGuest } from "./link-fixtures";
import { GW_A, GW_B, inDay, linkItem, options, runItem } from "../../storage/test/day-fixtures";
import { fakeNetwork, gateway, hostedOf, type Hosted } from "../../storage/test/fake-gateway";

const WALLET = testPlayer(810);
const check = replayCheck(tapRegistry, tapOpts.appSalt);
// What verify.yml and pay.yml run: no --limit, so 1.
const WORKFLOW_LIMIT = 1;

interface Cast {
  readonly payable: TestGuest;
  readonly below: TestGuest;
  readonly top: SignedItem;
  readonly paid: SignedItem;
  readonly low: SignedItem;
  readonly paidLink: SignedItem;
  readonly lowLink: SignedItem;
}

// `top` is the best run, unlinked. `paid` is linked: the pot pays it. `low` is linked and ranked below.
async function cast(): Promise<Cast> {
  const payable = await newGuest();
  const below = await newGuest();
  return {
    payable,
    below,
    top: await runItem(tapReplay(testPlayer(811), 9)),
    paid: await runItem(tapReplay(payable.key, 6)),
    low: await runItem(tapReplay(below.key, 3)),
    paidLink: await linkItem(await linkOf(payable, WALLET)),
    lowLink: await linkItem(await linkOf(below, testPlayer(812))),
  };
}

const placed = (c: Cast): Hosted[] => [
  hostedOf(c.top, inDay(10)),
  hostedOf(c.paid, inDay(11)),
  hostedOf(c.low, inDay(12)),
  hostedOf(c.paidLink, inDay(13)),
  hostedOf(c.lowLink, inDay(14)),
];

interface Settled {
  readonly source: DaySource;
  readonly settled: DaySettlement;
  readonly report: ArweaveReport;
}

async function settle(a: readonly Hosted[], b: readonly Hosted[], limit = 10): Promise<Settled> {
  const source = await readDay(options(fakeNetwork(gateway(GW_A, a), gateway(GW_B, b)).fetch));
  const settled = await settleDay(source.replays, source.links, tapRegistry, { ...tapOpts, limit });
  return { source, settled, report: arweaveReport(source, settled, check) };
}

const without = (hosted: readonly Hosted[], ...ids: string[]): Hosted[] => hosted.filter((h) => !ids.includes(h.id));
const moved = (hosted: readonly Hosted[], id: string, height: number): Hosted[] => hosted.map((h) => (h.id === id ? { ...h, block: inDay(height) } : h));
const at = async (replay: Replay, height: number): Promise<Hosted> => hostedOf(await runItem(replay), inDay(height));

describe("a gap between gateways blocks the payment only where it could change it (V3)", () => {
  let c: Cast;
  let all: Hosted[];

  beforeAll(async () => {
    c = await cast();
    all = placed(c);
  });

  test("with both gateways agreeing, the linked run is payable and nothing is contested", async () => {
    const { report } = await settle(all, all);
    expect(report.payable).toMatchObject({ id: c.paid.id, wallet: WALLET });
    expect(report.source).toMatchObject({ complete: true, contested: [] });
  });

  test("the payable run listed by one gateway only: incomplete", async () => {
    const { report } = await settle(all, without(all, c.paid.id));
    expect(report.payable).toMatchObject({ id: c.paid.id });
    expect(report.source.contested).toEqual([{ id: c.paid.id, kind: "replay", about: "listed", detail: `missing on ${GW_B}` }]);
    expect(report.source.complete).toBe(false);
  });

  test("a guest's run ranked above the payable one, placed in two blocks: the pot never pays it, nothing at stake", async () => {
    const { source, report } = await settle(all, moved(all, c.top.id, 20));
    expect(source.disagreements.map((d) => [d.id, d.about])).toEqual([[c.top.id, "block"]]);
    expect(report.source).toMatchObject({ complete: true, contested: [] });
  });

  test("the link of the payable key listed by one gateway only: incomplete", async () => {
    const { report } = await settle(all, without(all, c.paidLink.id));
    expect(report.source.contested?.map((d) => [d.id, d.kind, d.about])).toEqual([[c.paidLink.id, "link", "listed"]]);
    expect(report.source.complete).toBe(false);
  });

  test("a run ranked below the payable one, or its link, seen by one gateway only: nothing at stake, the day stays complete", async () => {
    const { source, report } = await settle(all, without(all, c.low.id, c.lowLink.id));
    expect(source.disagreements).toHaveLength(2);
    expect(report.source).toMatchObject({ complete: true, contested: [] });
  });

  test("with no payable run, a gap blocks nothing: nothing would be paid", async () => {
    const { report } = await settle(without(all, c.paidLink.id, c.lowLink.id), without(all, c.paidLink.id, c.lowLink.id, c.top.id));
    expect(report.payable).toBeNull();
    expect(report.source).toMatchObject({ complete: true, contested: [] });
  });

  test("a copy of a guest's inputs, placed older by one gateway alone: the guest is never paid, nothing at stake", async () => {
    const copy = await at(tapReplay(testPlayer(813), 9), 2);
    const { settled, report } = await settle([...all, copy], all);
    expect(settled.rejected).toContainEqual({ id: c.top.id, reason: "copied-inputs" });
    expect(report.source).toMatchObject({ complete: true, contested: [] });
  });
});

describe("only a run some replay found valid is at stake, at the limit the workflows run (STORAGE-VERIFIER-01)", () => {
  let c: Cast;
  let all: Hosted[];

  beforeAll(async () => {
    c = await cast();
    all = placed(c);
  });

  const expectPaid = (out: Settled): void => {
    expect(out.report.payable).toMatchObject({ id: c.paid.id, wallet: WALLET });
    expect(out.report.source).toMatchObject({ complete: true, contested: [] });
    expect(arweaveExitCode(out.report)).toBe(0);
  };

  test("A. a forged run claiming a score between the best and the payable one, never replayed, listed by one gateway", async () => {
    const forged = await at({ ...tapReplay(testPlayer(912), 7), score: 17 }, 500);
    const out = await settle([...all, forged], all, WORKFLOW_LIMIT);
    expect(out.settled.unchecked).toContain(forged.id);
    expectPaid(out);
  });

  test("B. an invalid copy of the payable run's inputs in its block, listed by one gateway", async () => {
    const copy = await at({ ...tapReplay(testPlayer(913), 6), score: 1 }, 11);
    expectPaid(await settle([...all, copy], all, WORKFLOW_LIMIT));
  });

  test("an invalid copy in an older block, which the copy check replayed and refused, listed by one gateway", async () => {
    const copy = await at({ ...tapReplay(testPlayer(914), 6), score: 1 }, 8);
    expectPaid(await settle([...all, copy], all, WORKFLOW_LIMIT));
  });

  test("an honest guest's run between the best and the payable one, listed by one gateway", async () => {
    const guest = await at(tapReplay(testPlayer(915), 7), 30);
    const out = await settle([...all, guest], all, WORKFLOW_LIMIT);
    expect(out.settled.unchecked).toContain(guest.id);
    expectPaid(out);
  });

  test("the best run, a guest's, listed by one gateway only", async () => {
    expectPaid(await settle(all, without(all, c.top.id), WORKFLOW_LIMIT));
  });

  test("an invalid copy of the payable run's inputs placed in two blocks: no replay finds it valid", async () => {
    const copy = await at({ ...tapReplay(testPlayer(916), 6), score: 1 }, 20);
    expectPaid(await settle([...all, copy], [...all, { ...copy, block: inDay(5) }], WORKFLOW_LIMIT));
  });

  test("a valid copy of the payable run's inputs placed in two blocks: on the other gateway it is older and owns them", async () => {
    const copy = await at(tapReplay(testPlayer(917), 6), 20);
    const out = await settle([...all, copy], [...all, { ...copy, block: inDay(5) }], WORKFLOW_LIMIT);
    expect(out.report.payable).toMatchObject({ id: c.paid.id });
    expect(out.report.source.contested?.map((d) => [d.id, d.about])).toEqual([[copy.id, "block"]]);
    expect(out.report.source.complete).toBe(false);
  });

  test("another valid run of the payable key at the same score, placed in two blocks: on the other gateway it comes first", async () => {
    const again = await at(tapReplay(c.payable.key, 6, 1), 20);
    const out = await settle([...all, again], [...all, { ...again, block: inDay(5) }], WORKFLOW_LIMIT);
    expect(out.report.payable).toMatchObject({ id: c.paid.id });
    expect(out.report.source.contested?.map((d) => [d.id, d.about])).toEqual([[again.id, "block"]]);
    expect(out.report.source.complete).toBe(false);
  });
});

describe("a linked run set aside as a copy (STORAGE-VERIFIER-02)", () => {
  let guest: TestGuest;
  let paid: Hosted;
  let link: Hosted;

  beforeAll(async () => {
    guest = await newGuest();
    paid = await at(tapReplay(guest.key, 9), 10);
    link = hostedOf(await linkItem(await linkOf(guest, WALLET)), inDay(5));
  });

  test("C. the only linked run, its inputs placed older by one gateway alone: incomplete, not a day without winner", async () => {
    const copy = await at(tapReplay(testPlayer(918), 9), 4);
    const out = await settle([paid, link, copy], [paid, link], WORKFLOW_LIMIT);
    expect(out.settled.rejected).toContainEqual({ id: paid.id, reason: "copied-inputs" });
    expect(out.report.payable).toBeNull();
    expect(out.report.source.contested?.map((d) => [d.id, d.about])).toEqual([[copy.id, "listed"]]);
    expect(out.report.source.complete).toBe(false);
  });

  test("the same copy placed older by both gateways: a real copy, nobody is paid and the day is settled", async () => {
    const copy = await at(tapReplay(testPlayer(919), 9), 4);
    const out = await settle([paid, link, copy], [paid, link, copy], WORKFLOW_LIMIT);
    expect(out.report.payable).toBeNull();
    expect(out.report.source).toMatchObject({ complete: true, contested: [] });
  });

  test("a newer run of the same inputs cannot own them: listed by one gateway, it blocks nothing", async () => {
    const copy = await at(tapReplay(testPlayer(920), 9), 30);
    const out = await settle([paid, link, copy], [paid, link], WORKFLOW_LIMIT);
    expect(out.report.payable).toMatchObject({ id: paid.id });
    expect(out.report.source).toMatchObject({ complete: true, contested: [] });
  });

  test("a linked run ahead of the payable one, set aside as a copy by an owner listed on one gateway: incomplete", async () => {
    const second = await newGuest();
    const payable = await at(tapReplay(second.key, 6), 11);
    const secondLink = hostedOf(await linkItem(await linkOf(second, testPlayer(821))), inDay(6));
    const owner = await at(tapReplay(testPlayer(921), 9), 2);
    const out = await settle([paid, link, payable, secondLink, owner], [paid, link, payable, secondLink], WORKFLOW_LIMIT);
    expect(out.report.payable).toMatchObject({ id: payable.id });
    expect(out.report.source.contested?.map((d) => d.id)).toEqual([owner.id]);
    expect(out.report.source.complete).toBe(false);
  });
});

describe("contestedDisagreements replays a run only when its verdict decides", () => {
  const paid = tapReplay(testPlayer(830), 6);
  const forged: Replay = { ...tapReplay(testPlayer(831), 7), score: 17 };
  const copy = tapReplay(testPlayer(832), 6);
  const entry = (id: string, height: number, replay: Replay) => ({ id, height, replay: serializeReplay(replay) });
  const gap = (id: string, about: Disagreement["about"]): Disagreement => ({ id, kind: "replay", about, detail: "" });

  const source = (disagreements: readonly Disagreement[]): DaySource => ({
    day: tapOpts.day,
    network: "devnet",
    replays: [entry("paid", 11, paid), entry("forged", 12, forged), entry("copy", 20, copy)],
    links: [],
    rejected: [],
    disagreements,
    gateways: [],
    saturated: false,
    complete: true,
  });
  const payable = { id: "paid", height: 11, player: paid.player, score: paid.score, stateHash: paid.stateHash, wallet: WALLET };
  const settled: DaySettlement = {
    game: tapOpts.gameForDay(),
    winner: payable,
    payable,
    ranking: [payable],
    rejected: [],
    unchecked: ["forged", "copy"],
    skipped: [],
    replays: 1,
    complete: true,
    digest: "0".repeat(64),
    links: { accepted: [], rejected: [], ignored: [] },
  };

  function counted(verdict: boolean): { readonly check: RunCheck; readonly asked: string[] } {
    const asked: string[] = [];
    const stub: RunCheck = (replay) => {
      asked.push(replay.player);
      return verdict;
    };
    return { asked, check: stub };
  }

  test("a run never replayed that could own the payable run's inputs is replayed once, and contested when valid", () => {
    const { check: stub, asked } = counted(true);
    const contested = contestedDisagreements(source([gap("forged", "listed"), gap("copy", "block"), gap("copy", "metadata")]), settled, stub);
    expect(contested).toEqual([gap("copy", "block")]);
    expect(asked).toEqual([copy.player]);
  });

  test("the same run found invalid blocks nothing", () => {
    const { check: stub } = counted(false);
    expect(contestedDisagreements(source([gap("copy", "block")]), settled, stub)).toEqual([]);
  });

  test("listed by one gateway only, a newer run cannot own the inputs: no replay, nothing contested", () => {
    const { check: stub, asked } = counted(true);
    expect(contestedDisagreements(source([gap("copy", "listed")]), settled, stub)).toEqual([]);
    expect(asked).toEqual([]);
  });
});
