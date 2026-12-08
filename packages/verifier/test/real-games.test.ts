import { describe, expect, test } from "bun:test";
import {
  APP_SALT_DEV,
  createReplay,
  daySeed,
  parsePubkey,
  playerSeed,
  serializeReplay,
  simulate,
  verifyReplay,
  type InputEvent,
  type Replay,
} from "@baton/engine";
import { calendar as frozenCalendar, gameForDay, registry } from "@baton/games";
import { perfectBot } from "@baton/games/pass-the-baton";
import { referenceBot } from "../../games/src/stack-ranking/bot";
import { perfectBot as perfectBox, noisyBot as sloppyThrower } from "../../games/src/suggestion-box/bot";
import { rankDay } from "../src/rank";
import type { StoredReplay } from "../src/store";
import { testPlayer } from "./fixtures";

const calendar = (day: number): string => gameForDay(day).definition.id;
// The first day of the frozen calendar: any earlier day has no game.
const firstDayOf = (game: string, from = frozenCalendar[0]!.day): number => {
  let day = from;
  while (calendar(day) !== game) day++;
  return day;
};

function seedOf(player: string, day: number): Uint8Array {
  const key = parsePubkey(player);
  if (!key.ok) throw new Error(`bad player ${player}: ${key.error}`);
  return playerSeed(daySeed(day, APP_SALT_DEV), key.value);
}

function play(game: string, player: string, day: number, bot: (seed: Uint8Array) => { readonly events: readonly InputEvent[]; readonly ticks: number }): Replay {
  const def = registry.get(game);
  if (def === undefined) throw new Error(`no game ${game}`);
  const seed = seedOf(player, day);
  const run = bot(seed);
  const sim = simulate(def, seed, run.events, run.ticks);
  if (!sim.ok) throw new Error(sim.error);
  return createReplay(def, { day, player, events: run.events, ticks: sim.value.ticksRun, score: sim.value.score, stateHash: sim.value.stateHash });
}

const stored = (id: string, height: number, replay: Replay): StoredReplay => ({ id, height, replay: serializeReplay(replay) });

describe("the day's game is the calendar's", () => {
  const day = firstDayOf("pass-the-baton");
  const honest = play("pass-the-baton", testPlayer(1), day, perfectBot);
  const offCalendar = play("stack-ranking", testPlayer(2), day, referenceBot);

  test("a valid Stack Ranking run outscores a perfect Pass the Baton run", () => {
    expect(honest.score).toBe(2400);
    expect(offCalendar.score).toBeGreaterThan(honest.score);
    expect(verifyReplay(offCalendar, registry, { appSalt: APP_SALT_DEV }).ok).toBe(true);
  });

  test("on a Pass the Baton day it is rejected and the perfect run wins", () => {
    const result = rankDay([stored("honest", 10, honest), stored("other", 1, offCalendar)], registry, {
      day,
      appSalt: APP_SALT_DEV,
      gameForDay: calendar,
    });
    expect(result.game).toBe("pass-the-baton");
    expect(result.winner?.id).toBe("honest");
    expect(result.rejected).toEqual([{ id: "other", reason: "wrong-game" }]);
  });
});

describe("a Suggestion Box run copied under another key", () => {
  // Two keys whose seeds deal the twelve baskets in the same order on this day, found by search.
  // Since version 2 of the rules each key also draws its own fine box offsets, so the same
  // throws no longer land the same way under the other key.
  const day = 20_797;
  const owner = "2csJGLHcuwzeYhj9CvkgUaLJeeMCuQ2sLG3FAbtEiSpD";
  const thief = "Ha9X32ZAzPpU5d4ojfXUrmCRQqVFVSCDKNDH2c5GRxik";
  const throws = sloppyThrower(seedOf(owner, day), new Uint8Array(32).fill(7));
  const original = play("suggestion-box", owner, day, () => throws);
  // The thief pastes the run as it is, claimed score included…
  const verbatim: Replay = { ...original, player: thief };
  // …or replays the same inputs under the thief's key and claims what they really score there.
  const replayed = play("suggestion-box", thief, day, () => throws);
  const opts = { day, appSalt: APP_SALT_DEV, gameForDay: calendar };

  test("loses points under the thief's key", () => {
    expect(calendar(day)).toBe("suggestion-box");
    expect(original.score).toBeGreaterThan(0);
    expect(replayed.inputs).toBe(original.inputs);
    expect(replayed.score).toBeLessThan(original.score);
    expect(verifyReplay(replayed, registry, { appSalt: APP_SALT_DEV })).toMatchObject({ ok: true, score: replayed.score });
  });

  test("pasted with the owner's score, fails its own replay", () => {
    expect(verifyReplay(verbatim, registry, { appSalt: APP_SALT_DEV })).toMatchObject({ ok: false, reason: "score-mismatch" });
    const ranked = rankDay([stored("original", 4, original), stored("copy", 5, verbatim)], registry, opts);
    expect(ranked.winner?.id).toBe("original");
    expect(ranked.rejected).toEqual([{ id: "copy", reason: "score-mismatch" }]);
  });

  test("replayed honestly, the identical inputs still count once: only the older of the two", () => {
    // Limit 2: the copy scores below the original, and only a place on the board earns it a replay.
    const later = rankDay([stored("original", 4, original), stored("copy", 5, replayed)], registry, { ...opts, limit: 2 });
    expect(later.winner?.id).toBe("original");
    expect(later.rejected).toEqual([{ id: "copy", reason: "copied-inputs" }]);
    const earlier = rankDay([stored("original", 4, original), stored("copy", 3, replayed)], registry, { ...opts, limit: 2 });
    expect(earlier.winner?.id).toBe("copy");
    expect(earlier.rejected).toEqual([{ id: "original", reason: "copied-inputs" }]);
  });
});

describe("day 20801: a copy landed in the leader's block under a lower id", () => {
  const day = 20_801;
  const maxTicks = registry.get("suggestion-box")!.maxTicks;
  const leaderRun = perfectBox(seedOf(testPlayer(1), day));
  const leader = play("suggestion-box", testPlayer(1), day, () => leaderRun);
  const second = play("suggestion-box", testPlayer(2), day, (seed) => sloppyThrower(seed, new Uint8Array(32).fill(3)));
  // The thief pastes the leader's inputs under a key of their own and plays the clock out.
  const copy = play("suggestion-box", testPlayer(3), day, () => ({ events: leaderRun.events, ticks: maxTicks }));
  const opts = { day, appSalt: APP_SALT_DEV, gameForDay: calendar, limit: 3 };

  test("the copy is a valid run with the leader's inputs and a lower score", () => {
    expect(calendar(day)).toBe("suggestion-box");
    expect(copy.inputs).toBe(leader.inputs);
    expect(verifyReplay(copy, registry, { appSalt: APP_SALT_DEV }).ok).toBe(true);
    expect(leader.score).toBeGreaterThan(second.score);
    expect(second.score).toBeGreaterThan(copy.score);
  });

  test("the leader keeps the day: an id chosen by the depositor never voids a run", () => {
    const result = rankDay([stored("m-leader", 100, leader), stored("a-copy", 100, copy), stored("z-second", 100, second)], registry, opts);
    expect(result.winner?.id).toBe("m-leader");
    expect(result.rejected).toEqual([]);
  });
});
