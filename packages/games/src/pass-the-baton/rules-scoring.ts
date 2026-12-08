export const TAP = 1;

export const PERFECT_POINTS = 100;
export const POINTS_PER_TICK = 7;
// Points on the edge of the widest zone (10 ticks): 100 - 7 * 10.
export const FLOOR_POINTS = 30;

const PERFECT_TICKS = 1;
const GOOD_TICKS = 3;

export const GRADE = Object.freeze({
  NONE: 0,
  PERFECT: 1,
  GOOD: 2,
  EARLY: 3,
  LATE: 4,
  DROPPED: 5,
} as const);

export type Grade = (typeof GRADE)[keyof typeof GRADE];

const distance = (error: number): number => (error < 0 ? -error : error);

// The zone width decides only whether the handoff counts. Inside it, points depend on the
// timing error alone, so the same error is worth the same on every seed.
export function passPoints(error: number, halfWidth: number): number {
  const off = distance(error);
  return off > halfWidth ? 0 : PERFECT_POINTS - POINTS_PER_TICK * off;
}

export function gradeOf(error: number, halfWidth: number): Grade {
  const off = distance(error);
  if (off > halfWidth) return GRADE.DROPPED;
  if (off <= PERFECT_TICKS) return GRADE.PERFECT;
  if (off <= GOOD_TICKS) return GRADE.GOOD;
  return error < 0 ? GRADE.EARLY : GRADE.LATE;
}

export function extendsStreak(grade: number): boolean {
  return grade === GRADE.PERFECT || grade === GRADE.GOOD;
}
