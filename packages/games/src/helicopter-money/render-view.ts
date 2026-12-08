// What the renderer reads from the rules, as pure functions of (previous, state, alpha).
// Nothing here writes a state: every number is display only.

import {
  MARK_PENDING,
  PASS_POINTS,
  PHASE_CRASHED,
  PHASE_FLYING,
  PHASE_READY,
  PHASE_TIME_UP,
  READY_TICKS,
  timeLeftTicks,
  type HeliState,
} from "./rules";
import {
  CEILING_Y,
  CRASH_CEILING,
  CRASH_FLOOR,
  CRASH_NONE,
  CRASH_PARTITION,
  FLOOR_Y,
  FP,
  PLAYER_HALF,
  PLAYER_X,
  SCROLL_SPEED,
  WALL_COUNT,
  WALL_WIDTH,
  crashCauseAt,
  fly,
  isCleared,
  openingOf,
  wallLeft,
  type CrashCause,
} from "./rules-world";

export const TICK_HZ = 60;
/** How fast the decor drifts while the CEO hovers before the first tap, in pixels per tick. */
const READY_DRIFT = 0.5;
const FLIGHT_SPEED = SCROLL_SPEED / FP;
/** The rotor sputters for this many ticks before the flight starts by itself. */
export const SPUTTER_TICKS = 60;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

export interface View {
  /** Ticks, with the fraction of the next one already elapsed. */
  readonly time: number;
  readonly flight: number;
  /** Centre of the CEO's box, logical pixels. */
  readonly y: number;
  /** Vertical speed, logical pixels per tick. */
  readonly vy: number;
  /** World scroll in logical pixels: the duct drifts before the first tap, then flies. */
  readonly scroll: number;
  /** Ticks since the tick that took the last tap (0 on the first frame that shows it), or Infinity. */
  readonly tapAge: number;
  /** Ticks since the last passage was scored, same origin, or Infinity. */
  readonly passAge: number;
  readonly ready: boolean;
  /** 0 to 1 over the last second before the flight starts by itself. */
  readonly sputter: number;
}

/** Interpolated view between the previous tick and the latest one. */
export function viewOf(previous: HeliState, state: HeliState, alpha: number): View {
  const k = state.tick === previous.tick ? 0 : alpha;
  const time = lerp(previous.tick, state.tick, k);
  const flight = lerp(previous.flightTicks, state.flightTicks, k);
  const waited = lerp(previous.tick - previous.flightTicks, state.tick - state.flightTicks, k);
  const ready = state.phase === PHASE_READY;
  return {
    time,
    flight,
    y: lerp(previous.y, state.y, k) / FP,
    vy: state.vy / FP,
    scroll: flight * FLIGHT_SPEED + waited * READY_DRIFT,
    tapAge: state.lastTapTick < 0 ? Number.POSITIVE_INFINITY : time - state.lastTapTick,
    passAge: state.lastPassTick < 0 ? Number.POSITIVE_INFINITY : time - state.lastPassTick,
    ready,
    sputter: ready ? Math.max(0, Math.min(1, (time - (READY_TICKS - SPUTTER_TICKS)) / SPUTTER_TICKS)) : 0,
  };
}

export interface WallView {
  readonly index: number;
  /** Left edge, logical pixels. */
  readonly left: number;
  readonly center: number;
  readonly opening: number;
  /** True while its coins still wait in the gap. */
  readonly coins: boolean;
}

/** Partitions on screen (or about to be), nearest first. */
export function wallsInView(state: HeliState, flight: number, width: number): readonly WallView[] {
  const out: WallView[] = [];
  const first = Math.max(0, state.nextWall - 1);
  const last = Math.min(WALL_COUNT - 1, state.nextWall + 3);
  for (let index = first; index <= last; index++) {
    const center = state.heights[index];
    if (center === undefined) continue;
    const left = (wallLeft(index, 0) - flight * SCROLL_SPEED) / FP;
    if (left > width + 40 || left + WALL_WIDTH < -40) continue;
    const coins = index > state.nextWall || (index === state.nextWall && state.centerMark === MARK_PENDING);
    out.push({ index, left, center, opening: openingOf(index), coins });
  }
  return out;
}

/** Ticks until a crash if the player stops tapping now, or null beyond the horizon. */
export function ticksToCrash(state: HeliState, horizon: number): number | null {
  if (state.phase !== PHASE_FLYING) return null;
  let body = { y: state.y, vy: state.vy };
  let wall = state.nextWall;
  for (let k = 1; k <= horizon; k++) {
    body = fly(body, false);
    const f = state.flightTicks + k;
    if (crashCauseAt(body.y, f, wall, state.heights) !== CRASH_NONE) return k;
    if (wall < WALL_COUNT && isCleared(wall, f)) wall++;
  }
  return null;
}

export interface Contact {
  readonly cause: CrashCause;
  /** Where the CEO met the obstacle, logical pixels. */
  readonly x: number;
  readonly y: number;
  /** +1 when the obstacle is below or ahead of the CEO's centre, -1 above. */
  readonly side: 1 | -1;
  /** True when he flew into the face of a partition rather than an edge of its gap. */
  readonly frontal: boolean;
}

export function contactOf(previous: HeliState, state: HeliState): Contact {
  const y = state.y / FP;
  if (state.crashCause === CRASH_CEILING) return { cause: CRASH_CEILING, x: PLAYER_X, y: CEILING_Y, side: -1, frontal: false };
  if (state.crashCause !== CRASH_PARTITION) return { cause: CRASH_FLOOR, x: PLAYER_X, y: FLOOR_Y, side: 1, frontal: false };
  const wall = state.nextWall;
  const center = state.heights[wall] ?? y;
  const half = openingOf(wall) / 2;
  const left = wallLeft(wall, state.flightTicks) / FP;
  const wasBeside = (PLAYER_X + PLAYER_HALF) * FP <= wallLeft(wall, previous.flightTicks);
  const side: 1 | -1 = y > center ? 1 : -1;
  if (wasBeside) return { cause: CRASH_PARTITION, x: left, y: Math.max(CEILING_Y, Math.min(FLOOR_Y, y)), side, frontal: true };
  return { cause: CRASH_PARTITION, x: PLAYER_X + 4, y: center + side * half, side, frontal: false };
}

export const isOver = (s: HeliState): boolean => s.phase === PHASE_CRASHED || s.phase === PHASE_TIME_UP;

export const secondsLeft = (s: HeliState): number => Math.ceil(timeLeftTicks(s) / TICK_HZ);

export const wasCentered = (s: HeliState): boolean => s.lastPassPoints > PASS_POINTS;
