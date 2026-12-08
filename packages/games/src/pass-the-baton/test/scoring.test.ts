import { describe, expect, test } from "bun:test";
import {
  FLOOR_POINTS,
  GRADE,
  gradeOf,
  passPoints,
  PERFECT_POINTS,
  POINTS_PER_TICK,
  extendsStreak,
} from "../rules-scoring";
import { HALF_WIDTH_CLASSES } from "../rules-content";

describe("points per handoff", () => {
  test("pays 100 on the ideal tick in every zone width", () => {
    for (const width of HALF_WIDTH_CLASSES) expect(passPoints(0, width)).toBe(PERFECT_POINTS);
    expect(PERFECT_POINTS).toBe(100);
  });

  test("loses 7 points per tick off the ideal tick", () => {
    const table = Array.from({ length: 11 }, (_, error) => passPoints(error, 10));
    expect(table).toEqual([100, 93, 86, 79, 72, 65, 58, 51, 44, 37, 30]);
    expect(POINTS_PER_TICK).toBe(7);
  });

  test("is symmetric for early and late taps", () => {
    for (const width of HALF_WIDTH_CLASSES) {
      for (let error = 0; error <= width + 2; error++) {
        expect(passPoints(-error, width)).toBe(passPoints(error, width));
      }
    }
  });

  test("bottoms out at the floor on the edge of the wide zone", () => {
    const wide = Math.max(...HALF_WIDTH_CLASSES);
    expect(passPoints(wide, wide)).toBe(FLOOR_POINTS);
    expect(FLOOR_POINTS).toBe(30);
    expect(passPoints(5, 5)).toBe(65);
    expect(passPoints(7, 7)).toBe(51);
  });
});

describe("points outside the zone and bounds", () => {
  test("pays nothing one tick outside the zone", () => {
    for (const width of HALF_WIDTH_CLASSES) {
      expect(passPoints(width + 1, width)).toBe(0);
      expect(passPoints(-(width + 1), width)).toBe(0);
      expect(passPoints(width + 500, width)).toBe(0);
    }
  });

  test("never increases as the error grows and stays in [0, 100]", () => {
    for (const width of HALF_WIDTH_CLASSES) {
      let previous = PERFECT_POINTS;
      for (let error = 0; error <= 40; error++) {
        const points = passPoints(error, width);
        expect(points).toBeLessThanOrEqual(previous);
        expect(points).toBeGreaterThanOrEqual(0);
        previous = points;
      }
    }
  });

  test("returns integers only", () => {
    for (let error = -12; error <= 12; error++) {
      for (const width of HALF_WIDTH_CLASSES) expect(Number.isInteger(passPoints(error, width))).toBe(true);
    }
  });
});

describe("grades", () => {
  test("PERFECT within one tick", () => {
    expect(gradeOf(0, 5)).toBe(GRADE.PERFECT);
    expect(gradeOf(1, 5)).toBe(GRADE.PERFECT);
    expect(gradeOf(-1, 5)).toBe(GRADE.PERFECT);
  });

  test("GOOD within three ticks", () => {
    expect(gradeOf(2, 5)).toBe(GRADE.GOOD);
    expect(gradeOf(-3, 10)).toBe(GRADE.GOOD);
    expect(gradeOf(3, 7)).toBe(GRADE.GOOD);
  });

  test("EARLY or LATE beyond three ticks but inside the zone", () => {
    expect(gradeOf(-4, 5)).toBe(GRADE.EARLY);
    expect(gradeOf(-10, 10)).toBe(GRADE.EARLY);
    expect(gradeOf(4, 5)).toBe(GRADE.LATE);
    expect(gradeOf(7, 7)).toBe(GRADE.LATE);
  });

  test("DROPPED outside the zone, on either side", () => {
    expect(gradeOf(6, 5)).toBe(GRADE.DROPPED);
    expect(gradeOf(-6, 5)).toBe(GRADE.DROPPED);
    expect(gradeOf(-11, 10)).toBe(GRADE.DROPPED);
  });

  test("only PERFECT and GOOD extend the streak", () => {
    expect(extendsStreak(GRADE.PERFECT)).toBe(true);
    expect(extendsStreak(GRADE.GOOD)).toBe(true);
    expect(extendsStreak(GRADE.EARLY)).toBe(false);
    expect(extendsStreak(GRADE.LATE)).toBe(false);
    expect(extendsStreak(GRADE.DROPPED)).toBe(false);
    expect(extendsStreak(GRADE.NONE)).toBe(false);
  });
});
