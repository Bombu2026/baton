// The relay seen as a world: every leg has a start and a white line on one long track, in art
// units (the 1080 x 1920 frame). The rules only know ticks; the renderer turns them into
// distances with the same closed form, so the baton tip touches the white line on the ideal
// tick. Pure functions of the state and a display tick T (tick + alpha).

import { clamp, easeInOutSine, lerp, smoothstep } from "@baton/art";
import { HANDOFF_PAUSE_TICKS, type PassState } from "./rules";
import { PASSES } from "./rules-content";
import { GRADE } from "./rules-scoring";

/** Figure scale and the ground line the runners stand on. */
export const SCALE = 1.3;
export const FEET_Y = 1560;
/** Track top of the art scene (grass in front of the fence). */
export const GROUND_Y = 1310;
/** From a leg's start to its white line: the distance the baton tip travels in `approach` ticks. */
export const TRACK = 540;
/** Receiver's hips past the line. Her open hand waits on the line. */
export const RECEIVER_HIPS = 76;
/** Runner's hips behind the baton tip, arm held out. */
export const RUNNER_TIP = 216;
/** Frozen frames on a handoff: both hands on the baton. */
export const HITSTOP = 4;
/** Screen x of the baton tip at the start and at the end of a leg: the runner charges a little. */
const TIP_SCREEN_START = 330;
const TIP_SCREEN_END = 520;
/**
 * Camera pan after a handoff (ticks), and how long it holds on a drop before it moves on.
 * Both end with the pause, so the camera is back on the runner before the next tap can land.
 */
const PAN_TICKS = HANDOFF_PAUSE_TICKS - HITSTOP;
const DROP_HOLD = 10;
const DROP_PAN_TICKS = HANDOFF_PAUSE_TICKS - DROP_HOLD;

export interface Leg {
  /** World x of the baton tip when the leg starts, and of the white line. */
  readonly start: number;
  readonly line: number;
  /** Art units per tick. */
  readonly speed: number;
  readonly approach: number;
  readonly halfWidth: number;
}

interface Memo {
  readonly approaches: readonly number[];
  readonly legs: readonly Leg[];
}

const memo = new WeakMap<readonly number[], Memo>();

/** Successful handoff: the receiver accelerates from rest to the next speed during the pause. */
const accelDistance = (speed: number): number => 0.5 * speed * (HANDOFF_PAUSE_TICKS - HITSTOP);

/** Legs laid end to end. A leg's start depends on how the previous one ended. */
export function legsOf(state: PassState): readonly Leg[] {
  const hit = memo.get(state.grades);
  if (hit && hit.approaches === state.approaches) return hit.legs;
  const legs: Leg[] = [];
  let start = 0;
  for (let i = 0; i < PASSES; i++) {
    const approach = state.approaches[i] ?? 1;
    const speed = TRACK / approach;
    const leg = { start, line: start + TRACK, speed, approach, halfWidth: state.halfWidths[i] ?? 0 };
    legs.push(leg);
    const next = TRACK / (state.approaches[i + 1] ?? approach);
    const dropped = state.grades[i] === GRADE.DROPPED;
    start = leg.line + RECEIVER_HIPS + RUNNER_TIP + (dropped ? 0 : accelDistance(next));
  }
  memo.set(state.grades, { approaches: state.approaches, legs });
  return legs;
}

export type Phase = "lead-in" | "run" | "after";

/** Which leg is on stage, and the clocks that drive it. */
export interface Moment {
  readonly phase: Phase;
  /** Leg being run, or the one that just ended. */
  readonly leg: number;
  /** Ticks since this leg's start (run) or since its end (after). */
  readonly u: number;
  /** Ticks since the previous leg ended (run phase only, Infinity otherwise). */
  readonly sincePrev: number;
  readonly grade: number;
  /** Ticks of the ended leg's error (after phase). */
  readonly error: number;
}

/** T is the display tick: the state's tick plus the interpolation alpha (and outro time). */
export function momentOf(state: PassState, T: number): Moment {
  const live = state.pass < PASSES && state.tick >= state.legStart;
  const resolved = state.lastResolvedAt >= 0;
  if (live) {
    return {
      phase: "run",
      leg: state.pass,
      u: T - state.legStart,
      sincePrev: resolved ? T - state.lastResolvedAt : Number.POSITIVE_INFINITY,
      grade: GRADE.NONE,
      error: 0,
    };
  }
  if (!resolved) return { phase: "lead-in", leg: 0, u: T - state.legStart, sincePrev: Number.POSITIVE_INFINITY, grade: GRADE.NONE, error: 0 };
  const leg = state.pass - 1;
  return { phase: "after", leg, u: T - state.lastResolvedAt, sincePrev: Number.POSITIVE_INFINITY, grade: state.grades[leg] ?? GRADE.NONE, error: state.lastError };
}

/** Baton tip world x during a leg, `elapsed` ticks after its start. */
export const tipAt = (leg: Leg, elapsed: number): number => leg.start + elapsed * leg.speed;

/** Where the tip sits on screen during a leg: it creeps forward as the runner charges. */
const tipScreen = (leg: Leg, elapsed: number): number => lerp(TIP_SCREEN_START, TIP_SCREEN_END, smoothstep(elapsed / leg.approach));

/** Camera left edge (world x at screen x = 0) while a leg runs. */
export const cameraDuring = (leg: Leg, elapsed: number): number => tipAt(leg, Math.max(0, elapsed)) - tipScreen(leg, Math.max(0, elapsed));

/** Camera left edge at any moment: follows the runner, holds on the impact, pans to the next. */
export function cameraAt(state: PassState, m: Moment): number {
  const legs = legsOf(state);
  const leg = legs[m.leg];
  if (leg === undefined) return 0;
  if (m.phase === "lead-in") return cameraDuring(leg, 0);
  if (m.phase === "run") {
    const follow = cameraDuring(leg, m.u);
    const prev = legs[m.leg - 1];
    if (prev === undefined || !Number.isFinite(m.sincePrev)) return follow;
    return blendFromHold(state, prev, m.leg - 1, m.sincePrev, follow);
  }
  const next = legs[m.leg + 1];
  const target = next === undefined ? endTarget(leg, m.u) : cameraDuring(next, m.u - HANDOFF_PAUSE_TICKS);
  return blendFromHold(state, leg, m.leg, m.u, target);
}

function blendFromHold(state: PassState, leg: Leg, index: number, since: number, target: number): number {
  const dropped = state.grades[index] === GRADE.DROPPED;
  const error = index === state.pass - 1 ? state.lastError : 0;
  const hold = cameraDuring(leg, leg.approach + error);
  const begin = dropped ? DROP_HOLD : HITSTOP;
  const span = dropped ? DROP_PAN_TICKS : PAN_TICKS;
  const w = clamp((since - begin) / span, 0, 1);
  return lerp(hold, target, easeInOutSine(w));
}

/** After the last handoff the camera drifts with the anchor and settles. */
function endTarget(leg: Leg, u: number): number {
  return cameraDuring(leg, leg.approach) + 260 * smoothstep(u / 70);
}
