// Display model: where the box, its lift and the baton are on screen at a fractional tick.
// Pure and display only. It reads the rules' state and never feeds anything back.

import { COUPLES } from "./rules-content";
import {
  descendingCrossing,
  FP,
  GRAVITY,
  LAUNCH_X,
  LAUNCH_Y,
  launchFor,
  NO_CROSSING,
  OUTCOME_CLEAN,
  OUTCOME_MISS,
  OUTCOME_RIM,
  OUTCOME_TIMEOUT,
  type Couple,
  type Launch,
} from "./rules-physics";
import { PHASE_AIM, PHASE_FLIGHT, PHASE_OVER, PHASE_RESULT, type SuggestionState } from "./rules";

export const TICK_S = 1 / 60;
export const LX = LAUNCH_X / FP;
export const LY = LAUNCH_Y / FP;
/** Floor line under the lift: the depth of the box. */
export const FLOOR_Y = 500;
/** Top face of the box spans the rim window, the slot the clean window (rules-physics). */
export const BOX = Object.freeze({ topHalf: 24, slotHalf: 10, height: 46, frontHalf: 27 });
/** Size of the CEO, the baton he holds (art units, before his scale), and the baton length on
 * screen in his paw and at the box. */
export const CEO_SCALE = 1.3;
export const CEO_HELD = 150;
export const NEAR_LEN = (CEO_HELD * CEO_SCALE) / 3;
export const FAR_LEN = 34;
/** Share of the baton length between its centre and the side handle. */
const HANDLE_FROM_CENTRE = 0.13;
const UP = Math.PI / 2;
const TAU = Math.PI * 2;
const TICKS_PER_TURN = 28;
const MOVE_S = 0.34;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const smooth = (k: number): number => {
  const x = clamp01(k);
  return x * x * (3 - 2 * x);
};
function easeOutBack(k: number): number {
  const x = clamp01(k) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
}

/** Seconds since the current phase started, smoothed by the tick fraction. */
export function phaseAge(state: SuggestionState, alpha: number): number {
  return Math.max(0, state.tick - state.phaseTick + alpha) * TICK_S;
}

export function coupleAt(state: SuggestionState, index: number): Couple {
  const i = Math.max(0, Math.min(state.order.length - 1, index));
  const base = COUPLES[state.order[i]!]!;
  return { ...base, boxX: base.boxX + state.offsets[i]! };
}

export interface BoxPlace {
  /** Centre of the slot and the plane of the opening, logical px. */
  readonly x: number;
  readonly top: number;
  readonly wind: number;
  /** 0 at rest, up to 1 while the lift carries the box to its new place. */
  readonly moving: number;
}

/** The box rides its lift to the next place during the first third of a second of a throw. */
export function boxPlace(state: SuggestionState, alpha: number): BoxPlace {
  const now = coupleAt(state, state.throwIndex);
  const here = { x: now.boxX / FP, top: now.boxTop / FP, wind: now.wind };
  if (state.phase !== PHASE_AIM || state.throwIndex === 0) return { ...here, moving: 0 };
  const k = phaseAge(state, alpha) / MOVE_S;
  if (k >= 1) return { ...here, moving: 0 };
  const before = coupleAt(state, state.throwIndex - 1);
  const e = easeOutBack(k);
  return { x: lerp(before.boxX / FP, here.x, e), top: lerp(before.boxTop / FP, here.top, e), wind: here.wind, moving: 1 - k };
}

export type BatonMode = "held" | "flying" | "planted" | "bouncing" | "lying" | "dropped" | "none";

export interface BatonView {
  readonly mode: BatonMode;
  readonly x: number;
  readonly y: number;
  /** Shaft angle for @baton/art: PI/2 is the white tip up. */
  readonly angle: number;
  /** Length on screen, logical px. */
  readonly length: number;
  /** Angular speed in rad/s, for the motion arcs. */
  readonly spin: number;
  /** Screen y under which the baton is inside the box, or null. */
  readonly clipBelow: number | null;
  /** Velocity in px/s, for the trail and the stretch. */
  readonly vx: number;
  readonly vy: number;
}

const NONE: BatonView = Object.freeze({ mode: "none", x: LX, y: LY, angle: UP, length: NEAR_LEN, spin: 0, clipBelow: null, vx: 0, vy: 0 });

interface FlightPlan {
  readonly launch: Launch;
  readonly couple: Couple;
  /** Tick where the baton reaches the depth of the box. */
  readonly depthTick: number;
  /** Tick where a miss meets the floor under the box. */
  readonly floorTick: number;
  /** Total rotation from release to the box, radians; a scoring throw ends upright. */
  readonly turn: number;
  readonly dir: number;
  /** Scoring throws slow their spin to enter the slot upright. */
  readonly settles: boolean;
}

function planFlight(state: SuggestionState): FlightPlan {
  const { shot } = state;
  const couple = coupleAt(state, state.throwIndex);
  const launch = launchFor(shot.aim, shot.power, couple.wind);
  const floorTick = descendingCrossing(LAUNCH_Y, launch.vy, GRAVITY, FLOOR_Y * FP);
  const depthTick = shot.crossTick !== NO_CROSSING ? shot.crossTick : floorTick;
  const settles = shot.outcome === OUTCOME_CLEAN || shot.outcome === OUTCOME_RIM;
  const turns = Math.max(1, Math.round(depthTick / TICKS_PER_TURN)) + (settles ? 0 : 0.25);
  return { launch, couple, depthTick, floorTick, turn: turns * TAU, dir: shot.aim < 0 ? -1 : 1, settles };
}

/** Rotation still to come before the box, and its rate per tick. */
function spinLeft(plan: FlightPlan, n: number): { readonly left: number; readonly rate: number } {
  const u = n / plan.depthTick;
  if (plan.settles) {
    const r = Math.max(0, 1 - u);
    return { left: plan.turn * r * r, rate: (2 * plan.turn * r) / plan.depthTick };
  }
  return { left: plan.turn * (1 - u), rate: plan.turn / plan.depthTick };
}

const posX = (l: Launch, n: number): number => (LAUNCH_X + n * l.vx + (l.ax * n * (n + 1)) / 2) / FP;
const posY = (l: Launch, n: number): number => (LAUNCH_Y + n * l.vy + (GRAVITY * n * (n + 1)) / 2) / FP;

function inFlight(plan: FlightPlan, n: number, boxX: number, boxTop: number): BatonView {
  const { launch } = plan;
  const x = posX(launch, n);
  const y = posY(launch, n);
  const depth = smooth(n / plan.depthTick);
  const spin = spinLeft(plan, n);
  const length = lerp(NEAR_LEN, FAR_LEN, depth);
  const overBox = Math.abs(x - boxX) <= BOX.topHalf + 6;
  const vy = launch.vy + GRAVITY * (n + 0.5);
  const entering = overBox && vy > 0 && y > boxTop - length * 0.6 && n >= plan.depthTick - 12;
  return {
    mode: "flying",
    x,
    y,
    angle: UP - plan.dir * spin.left,
    length,
    spin: plan.dir * spin.rate * 60,
    clipBelow: entering ? boxTop : null,
    vx: ((launch.vx + launch.ax * (n + 0.5)) / FP) * 60,
    vy: (vy / FP) * 60,
  };
}

/** A miss meets the floor: two small hops, then it lies flat with its handle up. */
function onFloor(plan: FlightPlan, sinceFloor: number): BatonView {
  const { launch } = plan;
  const x0 = posX(launch, plan.floorTick);
  const slide = (launch.vx / FP) * 60 * 0.12 * (1 - Math.exp(-sinceFloor * 6));
  const hop = sinceFloor < 0.5 ? Math.abs(Math.sin((sinceFloor / 0.5) * Math.PI * 2)) * (1 - sinceFloor / 0.5) * 9 : 0;
  const settle = smooth(sinceFloor / 0.35);
  const flat = plan.dir > 0 ? 0 : Math.PI;
  const landing = UP - plan.dir * spinLeft(plan, plan.floorTick).left;
  return { ...NONE, mode: sinceFloor < 0.5 ? "bouncing" : "lying", x: x0 + slide, y: FLOOR_Y - hop, angle: lerpAngle(landing, flat, settle), length: FAR_LEN };
}

function lerpAngle(a: number, b: number, k: number): number {
  const d = ((((b - a) % TAU) + TAU * 1.5) % TAU) - Math.PI;
  return a + d * k;
}

/** Baton planted in the slot: its side handle catches on the opening. */
function planted(x: number, top: number, angle: number, sink: number): BatonView {
  const y = top - FAR_LEN * HANDLE_FROM_CENTRE + sink * FAR_LEN * 0.9;
  return { ...NONE, mode: "planted", x, y, angle, length: FAR_LEN, clipBelow: top };
}

const SINK_FROM_S = 0.5;
const SINK_S = 0.16;
const RIM_HOP_S = 0.3;

function afterLanding(state: SuggestionState, age: number, box: BoxPlace): BatonView {
  const { shot } = state;
  const sink = smooth((age - SINK_FROM_S) / SINK_S);
  if (shot.outcome === OUTCOME_CLEAN) {
    const drop = smooth(age / 0.07);
    const wobble = Math.sin(age * 26) * Math.exp(-age * 7) * 0.22;
    const base = planted(box.x + shot.offset / FP, box.top, UP + wobble, sink);
    return { ...base, y: lerp(box.top, base.y, drop) };
  }
  if (shot.outcome === OUTCOME_RIM) {
    const side = shot.offset < 0 ? -1 : 1;
    const hitX = box.x + shot.offset / FP;
    const k = clamp01(age / RIM_HOP_S);
    const lean = UP + side * 0.38;
    if (k < 1) {
      const hop = Math.sin(k * Math.PI) * 16;
      const x = lerp(hitX, box.x + side * 4, smooth(k));
      const angle = UP + side * (0.9 * Math.sin(k * Math.PI) + 0.38 * k);
      const y = lerp(box.top - FAR_LEN * 0.5, box.top - FAR_LEN * HANDLE_FROM_CENTRE, smooth(k)) - hop;
      return { ...NONE, mode: "bouncing", x, y, angle, length: FAR_LEN, clipBelow: k > 0.6 ? box.top : null };
    }
    return planted(box.x + side * 4, box.top, lean + Math.sin(age * 20) * Math.exp(-(age - RIM_HOP_S) * 8) * 0.12, sink);
  }
  return NONE;
}

/** Where the thrown baton is. Held batons are drawn by the CEO, so "held" carries no position. */
export function batonView(state: SuggestionState, alpha: number, box: BoxPlace): BatonView {
  if (state.phase === PHASE_AIM) return { ...NONE, mode: "held" };
  if (state.phase === PHASE_OVER) return NONE;
  const { shot } = state;
  if (shot.outcome === OUTCOME_TIMEOUT) return { ...NONE, mode: "dropped" };
  const plan = planFlight(state);
  if (state.phase === PHASE_FLIGHT) {
    const n = Math.min(state.tick - state.phaseTick + alpha, shot.flightTicks);
    if (shot.outcome === OUTCOME_MISS && n >= plan.floorTick) return onFloor(plan, (n - plan.floorTick) * TICK_S);
    return inFlight(plan, n, box.x, box.top);
  }
  if (state.phase !== PHASE_RESULT) return NONE;
  const age = phaseAge(state, alpha);
  if (shot.outcome === OUTCOME_MISS) return onFloor(plan, (shot.flightTicks - plan.floorTick) * TICK_S + age);
  return afterLanding(state, age, box);
}

/** Tick, from the launch, where a miss hits the floor; null for any other throw. */
export function floorTickOf(state: SuggestionState): number | null {
  if (state.shot.outcome !== OUTCOME_MISS || state.phase === PHASE_AIM) return null;
  return planFlight(state).floorTick;
}

/** Point where a rim throw strikes the edge of the box. */
export function rimPoint(state: SuggestionState): { readonly x: number; readonly y: number } {
  const box = coupleAt(state, state.throwIndex);
  return { x: (box.boxX + state.shot.offset) / FP, y: box.boxTop / FP };
}
