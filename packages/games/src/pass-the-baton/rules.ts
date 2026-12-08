import type { GameDefinition, InputEvent } from "@baton/engine";
import { dealLegs, PASSES } from "./rules-content";
import { extendsStreak, GRADE, gradeOf, PERFECT_POINTS, passPoints, TAP, type Grade } from "./rules-scoring";

export const TICK_RATE = 60;
export const LEAD_IN_TICKS = 60;
export const HANDOFF_PAUSE_TICKS = 24;
export const MISS_PENALTY_TICKS = 60;
// 62 s on the clock. A perfect run takes 3 480 ticks (58 s), which leaves 4 s of slack.
export const CLOCK_TICKS = 3720;
export const MAX_SCORE = PASSES * PERFECT_POINTS;
const MIN_EVENT_GAP_TICKS = 5;
const MAX_EVENTS = 240;
const NO_RESOLUTION = -1;

export interface PassState {
  readonly tick: number;
  readonly approaches: readonly number[];
  readonly halfWidths: readonly number[];
  readonly pass: number;
  readonly legStart: number;
  readonly penaltyTicks: number;
  readonly score: number;
  readonly streak: number;
  readonly bestStreak: number;
  readonly grades: readonly number[];
  readonly lastPoints: number;
  readonly lastError: number;
  readonly lastResolvedAt: number;
}

const approachOf = (state: PassState): number => state.approaches[state.pass] ?? 0;

export const halfWidthOf = (state: PassState): number => state.halfWidths[state.pass] ?? 0;

// Closed form: the baton crosses the white line exactly `approach` ticks after the leg starts.
export const idealTick = (state: PassState): number => state.legStart + approachOf(state);

export const remainingTicks = (state: PassState): number => CLOCK_TICKS - state.tick - state.penaltyTicks;

export const legActive = (state: PassState): boolean => state.pass < PASSES && state.tick >= state.legStart;

function initialState(seed: Uint8Array): PassState {
  const legs = dealLegs(seed);
  return {
    tick: 0,
    approaches: legs.approaches,
    halfWidths: legs.halfWidths,
    pass: 0,
    legStart: LEAD_IN_TICKS,
    penaltyTicks: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    grades: Array.from({ length: PASSES }, () => GRADE.NONE),
    lastPoints: 0,
    lastError: 0,
    lastResolvedAt: NO_RESOLUTION,
  };
}

function resolve(state: PassState, at: number, error: number): PassState {
  const width = halfWidthOf(state);
  const grade: Grade = gradeOf(error, width);
  const points = passPoints(error, width);
  const streak = extendsStreak(grade) ? state.streak + 1 : 0;
  return {
    ...state,
    pass: state.pass + 1,
    legStart: at + HANDOFF_PAUSE_TICKS,
    penaltyTicks: state.penaltyTicks + (grade === GRADE.DROPPED ? MISS_PENALTY_TICKS : 0),
    score: state.score + points,
    streak,
    bestStreak: streak > state.bestStreak ? streak : state.bestStreak,
    grades: state.grades.map((g, i) => (i === state.pass ? grade : g)),
    lastPoints: points,
    lastError: error,
    lastResolvedAt: at,
  };
}

function applyTap(state: PassState, events: readonly InputEvent[]): PassState {
  if (!legActive(state) || !events.some((e) => e.code === TAP)) return state;
  return resolve(state, state.tick, state.tick - idealTick(state));
}

function advance(state: PassState): PassState {
  const next = { ...state, tick: state.tick + 1 };
  if (next.pass >= PASSES) return next;
  const overrun = next.tick - idealTick(next);
  return overrun > halfWidthOf(next) ? resolve(next, next.tick, overrun) : next;
}

function isOver(state: PassState): boolean {
  if (remainingTicks(state) <= 0) return true;
  return state.pass >= PASSES && state.tick >= state.legStart;
}

function serialize(state: PassState): Int32Array {
  return Int32Array.from([
    state.tick,
    state.pass,
    state.legStart,
    state.penaltyTicks,
    state.score,
    state.streak,
    state.bestStreak,
    state.lastPoints,
    state.lastError,
    state.lastResolvedAt,
    ...state.approaches,
    ...state.halfWidths,
    ...state.grades,
  ]);
}

export const passTheBatonGame: GameDefinition<PassState> = {
  id: "pass-the-baton",
  version: 1,
  tickRate: TICK_RATE,
  maxTicks: CLOCK_TICKS,
  maxScore: MAX_SCORE,
  minEventGapTicks: MIN_EVENT_GAP_TICKS,
  maxEvents: MAX_EVENTS,
  init: initialState,
  step: (state, events) => (isOver(state) ? state : advance(applyTap(state, events))),
  isOver,
  score: (state) => state.score,
  serialize,
};
