import { describe, expect, test } from "bun:test";
import { serializeReplay, sha256, toHex, utf8, type Replay } from "@baton/engine";
import { rankDay, type DayRanking, type RejectReason } from "../src/rank";
import type { StoredReplay } from "../src/store";
import {
  DAY,
  honestReplay,
  offCurvePlayer,
  opts,
  registry,
  tapBonus,
  tapOpts,
  tapRegistry,
  tapReplay,
  testPlayer,
  toyCalendar,
} from "./fixtures";

const HONEST = 269;
const entry = (id: string, height: number, replay: unknown): StoredReplay => ({ id, height, replay });

interface Corpus {
  readonly entries: readonly StoredReplay[];
  readonly fakeIds: ReadonlySet<string>;
  readonly winner: Replay;
  readonly expectedReasons: ReadonlyMap<string, RejectReason>;
}

function buildCorpus(): Corpus {
  const honest = Array.from({ length: HONEST }, (_, i) => honestReplay(testPlayer(i), 20 + ((i * 7) % 71)));
  const winner = honestReplay(testPlayer(1000), 100, 1);
  const entries: StoredReplay[] = honest.map((r, i) => entry(`h-${String(i).padStart(3, "0")}`, (i * 37) % 500, r));
  entries.push(entry("h-winner", 250, winner));
  const fakes: [string, unknown, RejectReason][] = [];
  for (let i = 0; i < 6; i++) {
    const base = honest[i * 11]!;
    fakes.push([`f-inflated-${i}`, { ...base, score: base.score + 1 + i }, "score-mismatch"]);
    const loner = honestReplay(testPlayer(4000 + i), 50);
    const hash = loner.stateHash.startsWith("f") ? `e${loner.stateHash.slice(1)}` : `f${loner.stateHash.slice(1)}`;
    fakes.push([`f-hash-${i}`, { ...loner, stateHash: hash }, "state-hash-mismatch"]);
    fakes.push([`f-stolen-${i}`, { ...winner, player: testPlayer(2000 + i) }, "score-mismatch"]);
  }
  for (let i = 0; i < 3; i++) {
    fakes.push([`f-game-${i}`, { ...honest[i]!, game: "snake" }, "wrong-game"]);
    fakes.push([`f-day-${i}`, { ...honest[i]!, day: DAY - 1 }, "wrong-day"]);
    fakes.push([`f-curve-${i}`, { ...honest[i]!, player: offCurvePlayer(i) }, "invalid-player"]);
  }
  fakes.push(["f-parse-0", JSON.stringify({ ...winner, bonus: 1 }), "parse-unknown-field"]);
  fakes.push(["f-parse-1", "{not json", "parse-invalid-json"]);
  fakes.push(["f-parse-2", { ...winner, score: "99" }, "parse-invalid-field"]);
  fakes.forEach(([id, replay], i) => entries.push(entry(id, 10 + i, replay)));
  return {
    entries,
    fakeIds: new Set(fakes.map(([id]) => id)),
    winner,
    expectedReasons: new Map(fakes.map(([id, , reason]) => [id, reason])),
  };
}

const corpus = buildCorpus();
const realRejections = (ranking: DayRanking) => ranking.rejected.filter((r) => r.reason !== "superseded");

describe("rankDay on 300 replays with 30 forgeries", () => {
  const full = rankDay(corpus.entries, registry, { ...opts, limit: corpus.entries.length });

  test("has 300 entries of which 30 are forged", () => {
    expect(corpus.entries.length).toBe(300);
    expect(corpus.fakeIds.size).toBe(30);
  });

  test("the planted winner comes out on top", () => {
    expect(full.winner?.id).toBe("h-winner");
    expect(full.winner?.player).toBe(corpus.winner.player);
    expect(full.winner?.score).toBe(corpus.winner.score);
    expect(full.ranking[0]).toEqual(full.winner!);
  });

  test("every forgery is rejected with the right reason and no honest entry is", () => {
    const rejected = realRejections(full);
    expect(new Set(rejected.map((r) => r.id))).toEqual(new Set(corpus.fakeIds));
    for (const r of rejected) expect(r.reason).toBe(corpus.expectedReasons.get(r.id)!);
    expect(full.ranking.length).toBe(HONEST + 1);
    expect(full.unchecked).toEqual([]);
  });

  test("keeps the best entry per player and marks the others superseded", () => {
    const players = full.ranking.map((r) => r.player);
    expect(new Set(players).size).toBe(players.length);
    expect(full.rejected.filter((r) => r.reason === "superseded")).toEqual([]);
  });

  test("ranking is sorted by score, then height, then id", () => {
    for (let i = 1; i < full.ranking.length; i++) {
      const a = full.ranking[i - 1]!;
      const b = full.ranking[i]!;
      const ordered = a.score > b.score || (a.score === b.score && (a.height < b.height || (a.height === b.height && a.id < b.id)));
      expect(ordered).toBe(true);
    }
  });

  test("the digest is the SHA-256 of the ranked ids and ignores input order", () => {
    expect(full.digest).toBe(toHex(sha256(utf8(full.ranking.map((r) => r.id).join("\n")))));
    const reversed = rankDay([...corpus.entries].reverse(), registry, { ...opts, limit: corpus.entries.length });
    expect(reversed).toEqual(full);
  });

  test("by default stops replaying once claims fall below the best valid score", () => {
    const quick = rankDay(corpus.entries, registry, opts);
    expect(quick.winner).toEqual(full.winner);
    expect(quick.ranking.length).toBeLessThan(5);
    expect(quick.unchecked.length).toBeGreaterThan(250);
    const stolen = quick.rejected.filter((r) => r.id.startsWith("f-stolen-"));
    expect(stolen.length).toBe(6);
  });

  test("limit asks for the N best valid players", () => {
    const top10 = rankDay(corpus.entries, registry, { ...opts, limit: 10 });
    expect(top10.ranking.length).toBeGreaterThanOrEqual(10);
    expect(top10.ranking.slice(0, 10)).toEqual(full.ranking.slice(0, 10));
  });
});

describe("rankDay rules", () => {
  const a = honestReplay(testPlayer(3000), 60);

  function findTie(): readonly [Replay, Replay] {
    const seen = new Map<number, Replay>();
    for (let i = 3001; ; i++) {
      const r = honestReplay(testPlayer(i), 60);
      const twin = seen.get(r.score);
      if (twin !== undefined) return [twin, r];
      seen.set(r.score, r);
    }
  }

  test("a tie goes to the lower height, then to the lower id", () => {
    const [x, y] = findTie();
    expect(rankDay([entry("x", 9, x), entry("y", 3, y)], registry, opts).winner?.id).toBe("y");
    expect(rankDay([entry("x", 2, x), entry("y", 3, y)], registry, opts).winner?.id).toBe("x");
    expect(rankDay([entry("y", 4, y), entry("x", 4, x)], registry, opts).winner?.id).toBe("x");
  });

  test("a player's lower entry is superseded by the best one", () => {
    const better = honestReplay(a.player, 95, 1);
    expect(better.score).toBeGreaterThan(a.score);
    const result = rankDay([entry("low", 1, a), entry("high", 2, better)], registry, { ...opts, limit: 5 });
    expect(result.ranking.map((r) => r.id)).toEqual(["high"]);
    expect(result.rejected).toEqual([{ id: "low", reason: "superseded" }]);
  });

  test("copies of one id merge on their content alone and keep the lowest height", () => {
    const merged = rankDay([entry("same", 1, a), entry("same", 1, { ...a })], registry, opts);
    expect(merged.ranking.map((r) => r.id)).toEqual(["same"]);
    expect(merged.rejected).toEqual([]);
    const heights = rankDay([entry("dup", 7, a), entry("dup", 2, serializeReplay(a)), entry("dup", 5, a)], registry, opts);
    expect(heights.rejected).toEqual([]);
    expect(heights.ranking.map((r) => [r.id, r.height])).toEqual([["dup", 2]]);
  });

  test("copies of one id with different content void the id", () => {
    const other = honestReplay(testPlayer(3100), 60);
    const conflict = rankDay([entry("dup", 1, a), entry("dup", 1, other)], registry, opts);
    expect(conflict.ranking).toEqual([]);
    expect(conflict.rejected).toEqual([{ id: "dup", reason: "duplicate-id" }]);
  });

  test("rejects malformed entries", () => {
    const result = rankDay([entry("", 1, a), entry("neg", -1, a), entry("frac", 1.5, a), entry("ok", 1, a)], registry, opts);
    expect(result.rejected).toEqual([
      { id: "", reason: "bad-entry" },
      { id: "frac", reason: "bad-entry" },
      { id: "neg", reason: "bad-entry" },
    ]);
    expect(result.ranking.map((r) => r.id)).toEqual(["ok"]);
  });

  test("rejects a run whose text is not canonical", () => {
    const pretty = JSON.stringify(a, null, 1);
    const result = rankDay([entry("pretty", 1, pretty)], registry, opts);
    expect(result.rejected).toEqual([{ id: "pretty", reason: "parse-non-canonical" }]);
  });

  test("an empty day has no winner and the digest of an empty list", () => {
    const result = rankDay([], registry, opts);
    expect(result.winner).toBeNull();
    expect(result.ranking).toEqual([]);
    expect(result.digest).toBe(toHex(sha256(new Uint8Array(0))));
  });

  test("refuses an invalid limit", () => {
    expect(() => rankDay([], registry, { ...opts, limit: 0 })).toThrow(RangeError);
    expect(() => rankDay([], registry, { ...opts, limit: 1.5 })).toThrow(RangeError);
  });
});

describe("rankDay keeps only the game of the day", () => {
  const toy = honestReplay(testPlayer(3200), 10);
  const taps = tapReplay(testPlayer(3201), 10);

  test("a higher score in another game never ranks", () => {
    expect(taps.score).toBeGreaterThan(toy.score);
    const result = rankDay([entry("toy", 2, toy), entry("taps", 1, taps)], tapRegistry, { ...tapOpts, gameForDay: toyCalendar });
    expect(result.game).toBe("toy-taps");
    expect(result.winner?.id).toBe("toy");
    expect(result.rejected).toEqual([{ id: "taps", reason: "wrong-game" }]);
  });

  test("asks the calendar for the day it ranks", () => {
    const asked: number[] = [];
    rankDay([], tapRegistry, { ...tapOpts, gameForDay: (day) => (asked.push(day), "tap-count") });
    expect(asked).toEqual([DAY]);
  });

  test("has no option to rank another game: an extra field changes nothing", () => {
    const smuggled = { ...opts, game: "tap-count" } as unknown as typeof opts;
    const result = rankDay([entry("toy", 2, toy), entry("taps", 1, taps)], tapRegistry, smuggled);
    expect(result.winner?.id).toBe("toy");
  });
});

describe("rankDay bounds the replays", () => {
  const honest = honestReplay(testPlayer(3300), 70);
  // A run of `player` whose claim beats the honest score by `extra`: it fails its replay.
  const forged = (player: string, extra: number): Replay => ({ ...honestReplay(player, 30), score: honest.score + extra });

  test("stops at the global budget, lists what it skipped and declares no winner it cannot prove", () => {
    const fakes = Array.from({ length: 50 }, (_, i) => entry(`f-${String(i).padStart(2, "0")}`, 1, forged(testPlayer(3400 + i), 1 + i)));
    const result = rankDay([...fakes, entry("honest", 2, honest)], registry, { ...opts, maxReplays: 20 });
    expect(result.replays).toBe(20);
    expect(result.skipped).toHaveLength(31);
    expect(result.skipped.every((s) => s.reason === "budget")).toBe(true);
    expect(result.skipped.map((s) => s.id)).toContain("honest");
    expect(result.complete).toBe(false);
    expect(result.winner).toBeNull();
  });

  test("replays at most N runs of one key before the other keys", () => {
    const fakes = Array.from({ length: 10 }, (_, i) => entry(`x-${i}`, 1, forged(testPlayer(3500), 1 + i)));
    const other = honestReplay(testPlayer(3501), 30);
    expect(other.score).toBeLessThan(honest.score);
    const result = rankDay([...fakes, entry("honest", 2, honest), entry("other", 3, other)], registry, {
      ...opts,
      limit: 2,
      maxReplaysPerPlayer: 2,
      maxReplays: 6,
    });
    expect(result.ranking.map((r) => r.id)).toEqual(["honest", "other"]);
    expect(result.replays).toBe(6);
    expect(result.skipped).toHaveLength(6);
    expect(result.skipped.every((s) => s.reason === "player-cap")).toBe(true);
    expect(result.winner).toBeNull();
  });

  test("forgeries filed under a key never push that key's own valid run out", () => {
    const fakes = Array.from({ length: 5 }, (_, i) => entry(`v-${i}`, 1, { ...honest, score: honest.score + 1 + i }));
    const runnerUp = honestReplay(testPlayer(3600), 20);
    expect(runnerUp.score).toBeLessThan(honest.score);
    const result = rankDay([...fakes, entry("victim", 9, honest), entry("runner", 1, runnerUp)], registry, {
      ...opts,
      maxReplaysPerPlayer: 2,
    });
    expect(result.winner?.id).toBe("victim");
    expect(result.complete).toBe(true);
    expect(result.skipped).toEqual([]);
  });

  test("an honest day stays complete under the default limits", () => {
    const result = rankDay([entry("honest", 1, honest)], registry, opts);
    expect(result).toMatchObject({ complete: true, skipped: [], replays: 1 });
  });

  test("refuses invalid caps", () => {
    expect(() => rankDay([], registry, { ...opts, maxReplays: 0 })).toThrow(RangeError);
    expect(() => rankDay([], registry, { ...opts, maxReplaysPerPlayer: 0.5 })).toThrow(RangeError);
  });
});

describe("rankDay keeps one owner for a set of inputs", () => {
  const [low, high] = (() => {
    let even: string | null = null;
    let odd: string | null = null;
    for (let i = 3700; even === null || odd === null; i++) {
      const key = testPlayer(i);
      if (tapBonus(key) === 0) even ??= key;
      else odd ??= key;
    }
    return [even, odd] as const;
  })();
  const original = tapReplay(low, 8);
  const copy: Replay = { ...tapReplay(high, 8) };

  test("the copy really replays under the other key, with a higher score", () => {
    expect(copy.inputs).toBe(original.inputs);
    expect(copy.score).toBe(original.score + 1);
    const each = rankDay([entry("copy", 9, copy)], tapRegistry, tapOpts);
    expect(each.winner?.id).toBe("copy");
  });

  test("only the oldest run counts; the copy is rejected", () => {
    const result = rankDay([entry("copy", 9, copy), entry("original", 4, original)], tapRegistry, tapOpts);
    expect(result.winner?.id).toBe("original");
    expect(result.rejected).toEqual([{ id: "copy", reason: "copied-inputs" }]);
  });

  test("the order flips with the heights", () => {
    const result = rankDay([entry("copy", 3, copy), entry("original", 4, original)], tapRegistry, { ...tapOpts, limit: 2 });
    expect(result.winner?.id).toBe("copy");
    expect(result.rejected).toEqual([{ id: "original", reason: "copied-inputs" }]);
  });

  test("in the same block, a copy filed under a lower id never voids the original", () => {
    const victim = tapReplay(high, 8);
    const lowerCopy = tapReplay(low, 8);
    expect(lowerCopy.score).toBe(victim.score - 1);
    const result = rankDay([entry("m-victim", 5, victim), entry("a-copy", 5, lowerCopy)], tapRegistry, { ...tapOpts, limit: 2 });
    expect(result.winner?.id).toBe("m-victim");
    expect(result.rejected).toEqual([]);
  });

  test("an older forgery with the same inputs does not void a valid run", () => {
    const fake: Replay = { ...copy, score: copy.score + 2 };
    const result = rankDay([entry("fake", 1, fake), entry("original", 4, original)], tapRegistry, tapOpts);
    expect(result.winner?.id).toBe("original");
    expect(result.rejected).toEqual([{ id: "fake", reason: "score-mismatch" }]);
  });

  test("a capped key's lower run, replayed for a copy check, never supersedes its better run", () => {
    const forged = entry("f", 4, { ...tapReplay(low, 2, 3), score: 30 });
    const better = entry("d", 3, tapReplay(low, 9, 1));
    const lower = entry("e", 1, original);
    const copied = entry("q", 2, copy);
    const result = rankDay([forged, better, copied, lower], tapRegistry, { ...tapOpts, maxReplaysPerPlayer: 1 });
    expect(result.winner?.id).toBe("d");
    expect(result.rejected).toEqual([
      { id: "f", reason: "score-mismatch" },
      { id: "q", reason: "copied-inputs" },
    ]);
  });

  test("different inputs under two keys are not copies", () => {
    const other = tapReplay(high, 8, 1);
    const result = rankDay([entry("a", 2, original), entry("b", 1, other)], tapRegistry, { ...tapOpts, limit: 2 });
    expect(result.ranking.map((r) => r.id)).toEqual(["b", "a"]);
    expect(result.rejected).toEqual([]);
  });
});
