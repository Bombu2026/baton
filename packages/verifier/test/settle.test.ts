import { describe, expect, test } from "bun:test";
import type { Replay } from "@baton/engine";
import { rankDay } from "../src/rank";
import { settleDay, settlePractice } from "../src/settle";
import type { StoredReplay } from "../src/store";
import { DAY, honestReplay, opts, registry, tapOpts, tapRegistry, tapReplay, testPlayer, toyCalendar } from "./fixtures";
import { linkOf, newGuest, storedLink, type TestGuest } from "./link-fixtures";

const WALLET = testPlayer(600);
const OTHER_WALLET = testPlayer(601);
const run = (id: string, height: number, replay: unknown): StoredReplay => ({ id, height, replay });

// Runs of distinct guest keys, best first, so each test can say which one is on top.
async function guestsByScore(count: number, accuracy = 60): Promise<readonly { readonly guest: TestGuest; readonly replay: Replay }[]> {
  const played = await Promise.all(
    Array.from({ length: count }, async () => {
      const guest = await newGuest();
      return { guest, replay: honestReplay(guest.key, accuracy) };
    }),
  );
  const scores = new Set(played.map((p) => p.replay.score));
  if (scores.size !== count) return guestsByScore(count, accuracy);
  return [...played].sort((a, b) => b.replay.score - a.replay.score);
}

describe("settleDay pays only a run whose guest key is linked", () => {
  test("a run played without an address, linked afterwards, becomes payable under that address", async () => {
    const [player] = await guestsByScore(1);
    const link = await linkOf(player!.guest, WALLET);

    const day = await settleDay([run("r1", 1, player!.replay)], [storedLink("l1", 7, link)], registry, opts);

    expect(day.payable).toMatchObject({ id: "r1", player: player!.guest.key, wallet: WALLET, score: player!.replay.score });
    expect(day.ranking).toEqual([{ id: "r1", height: 1, player: player!.guest.key, score: player!.replay.score, stateHash: player!.replay.stateHash, wallet: WALLET }]);
    expect(day.links.accepted.map((l) => l.id)).toEqual(["l1"]);
  });

  test("the best run without a link shows as a guest and the next linked run is payable", async () => {
    const [best, second, third] = await guestsByScore(3);
    const link = await linkOf(second!.guest, WALLET);

    const day = await settleDay(
      [run("best", 1, best!.replay), run("second", 2, second!.replay), run("third", 3, third!.replay)],
      [storedLink("l2", 4, link)],
      registry,
      opts,
    );

    expect(day.winner).toMatchObject({ id: "best", wallet: null });
    expect(day.payable).toMatchObject({ id: "second", wallet: WALLET });
    expect(day.ranking.map((r) => [r.id, r.wallet])).toEqual([
      ["best", null],
      ["second", WALLET],
    ]);
    expect(day.unchecked).toEqual(["third"]);
  });

  test("a link forged by a third party for someone else's guest key pays nobody", async () => {
    const [victim] = await guestsByScore(1);
    const thief = await newGuest();
    const forged = { ...(await linkOf(thief, OTHER_WALLET)), guest: victim!.guest.key };

    const day = await settleDay([run("victim", 1, victim!.replay)], [storedLink("forged", 2, forged)], registry, opts);

    expect(day.payable).toBeNull();
    expect(day.ranking[0]).toMatchObject({ id: "victim", wallet: null });
    expect(day.links.rejected).toEqual([{ id: "forged", reason: "bad-signature" }]);
  });

  test("two links for one guest key: the first one counts, the second is reported", async () => {
    const [player] = await guestsByScore(1);
    const first = await linkOf(player!.guest, WALLET);
    const second = await linkOf(player!.guest, OTHER_WALLET);

    const day = await settleDay([run("r", 1, player!.replay)], [storedLink("late", 9, second), storedLink("early", 2, first)], registry, opts);

    expect(day.payable).toMatchObject({ id: "r", wallet: WALLET });
    expect(day.links.ignored).toEqual([{ id: "late", guest: player!.guest.key, wallet: OTHER_WALLET, reason: "conflict", kept: "early" }]);
  });

  test("a link signed for another day is replayed in vain", async () => {
    const [player] = await guestsByScore(1);
    const yesterday = await linkOf(player!.guest, WALLET, DAY - 1);

    const day = await settleDay([run("r", 1, player!.replay)], [storedLink("old", 1, yesterday)], registry, opts);

    expect(day.payable).toBeNull();
    expect(day.ranking[0]?.wallet).toBeNull();
    expect(day.links.rejected).toEqual([{ id: "old", reason: "wrong-day" }]);
  });

  test("without any link nobody is payable and the ranking is unchanged", async () => {
    const [best, second] = await guestsByScore(2);
    const entries = [run("a", 1, best!.replay), run("b", 2, second!.replay)];

    const day = await settleDay(entries, [], registry, { ...opts, limit: 2 });
    const plain = rankDay(entries, registry, { ...opts, limit: 2 });

    expect(day.payable).toBeNull();
    expect(plain.payable).toBeNull();
    expect(day.ranking.map((r) => r.id)).toEqual(plain.ranking.map((r) => r.id));
    expect(day.winner?.id).toBe(plain.winner?.id ?? "");
    expect(day.digest).toBe(plain.digest);
  });
});

describe("settleDay keeps the protections of rankDay", () => {
  test("a linked key cannot take the inputs of an older unlinked run", async () => {
    const owner = await newGuest();
    const thief = await newGuest();
    const original = tapReplay(owner.key, 8);
    const copy = tapReplay(thief.key, 8);
    expect(copy.inputs).toBe(original.inputs);

    const day = await settleDay([run("original", 1, original), run("copy", 2, copy)], [storedLink("l", 3, await linkOf(thief, WALLET))], tapRegistry, {
      ...tapOpts,
      limit: 2,
    });

    expect(day.payable).toBeNull();
    expect(day.rejected).toEqual([{ id: "copy", reason: "copied-inputs" }]);
  });

  test("only the game of the day ranks, linked or not", async () => {
    const guest = await newGuest();
    const taps = tapReplay(guest.key, 8);

    const day = await settleDay([run("taps", 1, taps)], [storedLink("l", 2, await linkOf(guest, WALLET))], tapRegistry, { ...tapOpts, gameForDay: toyCalendar });

    expect(day.payable).toBeNull();
    expect(day.rejected).toEqual([{ id: "taps", reason: "wrong-game" }]);
  });

  test("practice runs settle on their own, with the wallets of the day", async () => {
    const [player] = await guestsByScore(1);

    const practice = await settlePractice([run("p", 1, player!.replay)], [storedLink("l", 2, await linkOf(player!.guest, WALLET))], registry, {
      day: DAY,
      game: "toy-taps",
      appSalt: opts.appSalt,
    });

    expect(practice.ranking[0]).toMatchObject({ id: "p", wallet: WALLET });
  });

  test("a skipped claim of a linked key ahead of the payable run leaves the day unpaid", async () => {
    const [top, low] = await guestsByScore(2);
    const forged = { ...honestReplay(top!.guest.key, 30), score: top!.replay.score + 50 };
    const entries = [run("forged", 1, forged), run("top", 2, top!.replay), run("low", 3, low!.replay)];
    const limits = { ...opts, maxReplaysPerPlayer: 1, maxReplays: 2 };
    const lowLink = storedLink("l-low", 1, await linkOf(low!.guest, OTHER_WALLET));

    const linked = await settleDay(entries, [lowLink, storedLink("l-top", 1, await linkOf(top!.guest, WALLET))], registry, limits);
    const guest = await settleDay(entries, [lowLink], registry, limits);

    expect(linked.skipped).toEqual([{ id: "top", reason: "player-cap" }]);
    expect(linked.payable).toBeNull();
    expect(guest.skipped).toEqual([{ id: "top", reason: "player-cap" }]);
    expect(guest.winner).toBeNull();
    expect(guest.payable).toMatchObject({ id: "low", wallet: OTHER_WALLET });
  });
});

describe("rankDay with a payable filter", () => {
  test("replays past the limit only to find the best payable run", () => {
    const entries = [0, 1, 2, 3].map((i) => run(`r${i}`, i, honestReplay(testPlayer(700 + i), 40 + i * 15)));
    const scores = entries.map((e) => (e.replay as Replay).score);
    const order = [...entries].sort((a, b) => (b.replay as Replay).score - (a.replay as Replay).score);
    const last = order.at(-1)!;

    const result = rankDay(entries, registry, { ...opts, isPayable: (p) => p === (last.replay as Replay).player });

    expect(new Set(scores).size).toBe(4);
    expect(result.payable?.id).toBe(last.id);
    expect(result.winner?.id).toBe(order[0]!.id);
    expect(result.ranking.map((r) => r.id)).toEqual([order[0]!.id, last.id]);
    expect(result.unchecked.length).toBe(2);
  });
});
