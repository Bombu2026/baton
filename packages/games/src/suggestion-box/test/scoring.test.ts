import { describe, expect, test } from "bun:test";
import { OUTCOME_CLEAN, OUTCOME_MISS, OUTCOME_RIM, OUTCOME_TIMEOUT, type Outcome } from "../rules-physics";
import { applyOutcome, CLEAN_POINTS, EMPTY_TALLY, MAX_SCORE, RIM_POINTS, STREAK_BONUS_FROM, type Tally } from "../rules-score";
import { THROWS } from "../rules-content";

const play = (outcomes: readonly Outcome[]): Tally => outcomes.reduce((t, o) => applyOutcome(t, o).tally, EMPTY_TALLY);
const C = OUTCOME_CLEAN;
const R = OUTCOME_RIM;
const M = OUTCOME_MISS;

describe("points per throw", () => {
  test("a clean throw scores 3, a rim 2, a miss or a timeout 0", () => {
    expect(applyOutcome(EMPTY_TALLY, C).points).toBe(CLEAN_POINTS);
    expect(CLEAN_POINTS).toBe(3);
    expect(applyOutcome(EMPTY_TALLY, R).points).toBe(RIM_POINTS);
    expect(RIM_POINTS).toBe(2);
    expect(applyOutcome(EMPTY_TALLY, M).points).toBe(0);
    expect(applyOutcome(EMPTY_TALLY, OUTCOME_TIMEOUT).points).toBe(0);
  });

  test("counts each kind of outcome", () => {
    expect(play([C, R, M, OUTCOME_TIMEOUT, C])).toEqual({ score: 8, streak: 1, cleans: 2, rims: 1, misses: 2 });
  });
});

describe("clean streak multiplier", () => {
  test("doubles from the fourth clean throw in a row", () => {
    expect(STREAK_BONUS_FROM).toBe(4);
    const fiveCleans: readonly Outcome[] = [C, C, C, C, C];
    const tallies = fiveCleans.reduce<Tally[]>((acc, o) => [...acc, applyOutcome(acc.at(-1) ?? EMPTY_TALLY, o).tally], []);
    expect(tallies.map((t) => t.score)).toEqual([3, 6, 9, 15, 21]);
    expect(tallies.map((t) => t.streak)).toEqual([1, 2, 3, 4, 5]);
  });

  test("a rim breaks the streak and is never doubled", () => {
    const before = play([C, C, C, C]);
    const rim = applyOutcome(before, R);
    expect(rim.points).toBe(2);
    expect(rim.tally.streak).toBe(0);
    expect(play([C, C, C, C, R, C]).score).toBe(15 + 2 + 3);
  });

  test("a miss or a timeout breaks the streak", () => {
    expect(play([C, C, C, M, C]).score).toBe(12);
    expect(play([C, C, C, OUTCOME_TIMEOUT, C, C, C, C]).score).toBe(9 + 15);
  });

  test("does not mutate the tally it receives", () => {
    const tally = Object.freeze({ ...EMPTY_TALLY });
    expect(() => applyOutcome(tally, C)).not.toThrow();
    expect(tally).toEqual(EMPTY_TALLY);
  });
});

describe("maximum score", () => {
  test("twelve clean throws make 63", () => {
    expect(THROWS).toBe(12);
    expect(play(Array.from({ length: THROWS }, () => C)).score).toBe(63);
    expect(MAX_SCORE).toBe(63);
  });

  test("no sequence of the 3^12 outcome sequences beats 63", () => {
    const kinds: readonly Outcome[] = [C, R, M];
    let best = 0;
    const walk = (tally: Tally, depth: number): void => {
      if (depth === THROWS) {
        best = Math.max(best, tally.score);
        return;
      }
      for (const kind of kinds) walk(applyOutcome(tally, kind).tally, depth + 1);
    };
    walk(EMPTY_TALLY, 0);
    expect(best).toBe(MAX_SCORE);
  });
});
