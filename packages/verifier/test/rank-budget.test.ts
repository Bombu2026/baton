import { describe, expect, test } from "bun:test";
import type { Replay } from "@baton/engine";
import { toyGame } from "../../engine/src/testing/toy-game";
import { rankDay } from "../src/rank";
import type { StoredReplay } from "../src/store";
import { honestReplay, offCurvePlayer, opts, registry, testPlayer } from "./fixtures";

const FAKES = 1000;
const entry = (id: string, height: number, replay: unknown): StoredReplay => ({ id, height, replay });
const honest = honestReplay(testPlayer(6000), 70);
const base = honestReplay(testPlayer(6001), 30);
const linkedHonest = { ...opts, isPayable: (player: string): boolean => player === honest.player };
const fakeKey = (i: number): string => testPlayer(7000 + i);
// Every forgery claims at least the top score, so it sorts ahead of the honest run.
const atTop = (i: number, change: Partial<Replay>): Replay => ({ ...base, player: fakeKey(i), score: toyGame.maxScore, ...change });
const flood = (forge: (i: number) => Replay, count = FAKES): StoredReplay[] =>
  Array.from({ length: count }, (_, i) => entry(`f-${String(i).padStart(4, "0")}`, 1, forge(i)));

describe("a flood of forged claims never blocks the honest linked run", () => {
  test("the honest run scores below the top, so every forgery sorts ahead of it", () => {
    expect(honest.score).toBeLessThan(toyGame.maxScore);
  });

  const statics: readonly (readonly [string, (i: number) => Replay])[] = [
    ["score-above-max", (i) => atTop(i, { score: toyGame.maxScore + 1 })],
    ["engine-mismatch", (i) => atTop(i, { engine: `${toyGame.id}@${toyGame.version + 1}` })],
    ["tick-rate-mismatch", (i) => atTop(i, { tickRate: toyGame.tickRate + 1 })],
    ["invalid-player", (i) => atTop(i, { player: offCurvePlayer(i) })],
    ["invalid-inputs", (i) => atTop(i, { inputs: "A" })],
    ["replay-rejected", (i) => atTop(i, { ticks: toyGame.maxTicks + 1 })],
  ];
  for (const [reason, forge] of statics) {
    test(`1,000 claims rejected as ${reason} cost no replay`, () => {
      const result = rankDay([...flood(forge), entry("honest", 2, honest)], registry, linkedHonest);
      expect(result.payable?.id).toBe("honest");
      expect(result.complete).toBe(true);
      expect(result.replays).toBe(1);
      expect(result.rejected.filter((r) => r.reason === reason)).toHaveLength(FAKES);
    });
  }

  test("1,000 claims at the top score that fail their replay leave the honest run payable", () => {
    const result = rankDay([...flood((i) => atTop(i, {})), entry("honest", 2, honest)], registry, linkedHonest);
    expect(result.payable?.id).toBe("honest");
    expect(result.complete).toBe(true);
    expect(result.replays).toBe(FAKES + 1);
  });

  test("1,001 failing claims under one unlinked key leave the day complete", () => {
    const result = rankDay([...flood(() => atTop(0, {}), FAKES + 1), entry("honest", 2, honest)], registry, linkedHonest);
    expect(result.payable?.id).toBe("honest");
    expect(result.complete).toBe(true);
    expect(result.skipped).toEqual([]);
  });

  test("an explicit budget still bounds the replays", () => {
    const result = rankDay([...flood((i) => atTop(i, {}), 30), entry("honest", 2, honest)], registry, { ...linkedHonest, maxReplays: 10 });
    expect(result.replays).toBe(10);
    expect(result.complete).toBe(false);
    expect(result.payable).toBeNull();
  });
});
