import type { GameDefinition, InputEvent } from "@baton/engine";
import {
  CRASH_NONE,
  FLIGHT_TICKS,
  READY_TICKS,
  START_Y,
  FP,
  WALL_COUNT,
  crashCauseAt,
  fly,
  isCentered,
  isCleared,
  isPastMiddle,
  shuffleHeights,
  type CrashCause,
} from "./rules-world";

export { FLIGHT_TICKS, READY_TICKS } from "./rules-world";

export const TAP = 1;
export const PASS_POINTS = 10;
export const CENTER_BONUS = 5;
export const MAX_SCORE = WALL_COUNT * (PASS_POINTS + CENTER_BONUS);
const MIN_EVENT_GAP_TICKS = 6;
const MAX_TICKS = READY_TICKS + FLIGHT_TICKS;
// One tap every MIN_EVENT_GAP_TICKS for the whole game: the gate never drops a human tap.
const MAX_EVENTS = 930;

export const PHASE_READY = 0;
export const PHASE_FLYING = 1;
export const PHASE_CRASHED = 2;
export const PHASE_TIME_UP = 3;
export type Phase = typeof PHASE_READY | typeof PHASE_FLYING | typeof PHASE_CRASHED | typeof PHASE_TIME_UP;

export const MARK_PENDING = -1;
export const MARK_OFF_CENTER = 0;
export const MARK_CENTERED = 1;
export type CenterMark = typeof MARK_PENDING | typeof MARK_OFF_CENTER | typeof MARK_CENTERED;

export interface HeliState {
  readonly tick: number;
  readonly phase: Phase;
  readonly flightTicks: number;
  readonly y: number;
  readonly vy: number;
  readonly nextWall: number;
  readonly centerMark: CenterMark;
  readonly score: number;
  readonly passes: number;
  readonly centered: number;
  readonly taps: number;
  readonly lastTapTick: number;
  readonly lastPassTick: number;
  readonly lastPassPoints: number;
  readonly crashCause: CrashCause;
  readonly heights: readonly number[];
}

export function initHeli(seed: Uint8Array): HeliState {
  return {
    tick: 0,
    phase: PHASE_READY,
    flightTicks: 0,
    y: START_Y * FP,
    vy: 0,
    nextWall: 0,
    centerMark: MARK_PENDING,
    score: 0,
    passes: 0,
    centered: 0,
    taps: 0,
    lastTapTick: -1,
    lastPassTick: -1,
    lastPassPoints: 0,
    crashCause: CRASH_NONE,
    heights: shuffleHeights(seed),
  };
}

export function isOverHeli(state: HeliState): boolean {
  return state.phase === PHASE_CRASHED || state.phase === PHASE_TIME_UP || state.tick >= MAX_TICKS;
}

export function timeLeftTicks(state: HeliState): number {
  return Math.max(0, FLIGHT_TICKS - state.flightTicks);
}

function waitReady(state: HeliState): HeliState {
  const tick = state.tick + 1;
  return { ...state, tick, phase: tick >= READY_TICKS ? PHASE_FLYING : PHASE_READY };
}

function sampleCenter(state: HeliState): HeliState {
  if (state.centerMark !== MARK_PENDING || !isPastMiddle(state.nextWall, state.flightTicks)) return state;
  const centered = isCentered(state.y, state.heights[state.nextWall]!);
  return { ...state, centerMark: centered ? MARK_CENTERED : MARK_OFF_CENTER };
}

function scoreProgress(state: HeliState): HeliState {
  if (state.nextWall >= WALL_COUNT) return state;
  const sampled = sampleCenter(state);
  if (!isCleared(sampled.nextWall, sampled.flightTicks)) return sampled;
  const bonus = sampled.centerMark === MARK_CENTERED ? 1 : 0;
  const points = PASS_POINTS + bonus * CENTER_BONUS;
  return {
    ...sampled,
    nextWall: sampled.nextWall + 1,
    centerMark: MARK_PENDING,
    score: sampled.score + points,
    passes: sampled.passes + 1,
    centered: sampled.centered + bonus,
    lastPassTick: sampled.tick,
    lastPassPoints: points,
  };
}

function flyStep(state: HeliState, tapped: boolean): HeliState {
  const body = fly(state, tapped);
  const flightTicks = state.flightTicks + 1;
  const moved: HeliState = { ...state, tick: state.tick + 1, phase: PHASE_FLYING, y: body.y, vy: body.vy, flightTicks };
  const cause = crashCauseAt(body.y, flightTicks, state.nextWall, state.heights);
  if (cause !== CRASH_NONE) return { ...moved, phase: PHASE_CRASHED, crashCause: cause };
  const scored = scoreProgress(moved);
  return flightTicks >= FLIGHT_TICKS ? { ...scored, phase: PHASE_TIME_UP } : scored;
}

export function stepHeli(state: HeliState, events: readonly InputEvent[]): HeliState {
  if (isOverHeli(state)) return state;
  const tapped = events.some((event) => event.code === TAP);
  if (state.phase === PHASE_READY && !tapped) return waitReady(state);
  const turned = tapped ? { ...state, taps: state.taps + 1, lastTapTick: state.tick } : state;
  return flyStep(turned, tapped);
}

function serializeHeli(state: HeliState): Int32Array {
  return Int32Array.from([
    state.tick,
    state.phase,
    state.flightTicks,
    state.y,
    state.vy,
    state.nextWall,
    state.centerMark,
    state.score,
    state.passes,
    state.centered,
    state.taps,
    state.lastTapTick,
    state.lastPassTick,
    state.lastPassPoints,
    state.crashCause,
    ...state.heights,
  ]);
}

export const helicopterMoneyGame: GameDefinition<HeliState> = {
  id: "helicopter-money",
  version: 1,
  tickRate: 60,
  maxTicks: MAX_TICKS,
  maxScore: MAX_SCORE,
  minEventGapTicks: MIN_EVENT_GAP_TICKS,
  maxEvents: MAX_EVENTS,
  init: initHeli,
  step: stepHeli,
  isOver: isOverHeli,
  score: (state) => state.score,
  serialize: serializeHeli,
};
