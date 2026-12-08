// Integer flight model. Positions are in 1/256 of a logical pixel, time in ticks.
// Each tick: velocity += acceleration, then position += velocity. After n ticks:
// p(n) = p0 + n * v0 + a * n * (n + 1) / 2, so a throw resolves in closed form.

export const FP = 256;
export const LAUNCH_X = 180 * FP;
export const LAUNCH_Y = 580 * FP;
export const GRAVITY = 96;
export const VY_BASE = 2560;
export const VY_GAIN = 8;
export const VX_GAIN = 6;
export const WIND_UNIT = 2;
export const WIND_MAX = 3;
export const AIM_MAX = 160;
export const POWER_MAX = 300;
export const CLEAN_HALF = 10 * FP;
export const RIM_HALF = 24 * FP;
export const OFFSCREEN_Y = 690 * FP;
export const MAX_FLIGHT_TICKS = 108;
export const NO_CROSSING = -1;

export const OUTCOME_NONE = 0;
export const OUTCOME_CLEAN = 1;
export const OUTCOME_RIM = 2;
export const OUTCOME_MISS = 3;
export const OUTCOME_TIMEOUT = 4;
export type Outcome =
  | typeof OUTCOME_NONE
  | typeof OUTCOME_CLEAN
  | typeof OUTCOME_RIM
  | typeof OUTCOME_MISS
  | typeof OUTCOME_TIMEOUT;

export interface Couple {
  readonly boxX: number;
  readonly boxTop: number;
  readonly wind: number;
}

export interface Launch {
  readonly aim: number;
  readonly power: number;
  readonly vx: number;
  readonly vy: number;
  readonly ax: number;
}

export interface Shot {
  readonly aim: number;
  readonly power: number;
  readonly outcome: Outcome;
  readonly offset: number;
  readonly crossTick: number;
  readonly flightTicks: number;
}

export const NO_SHOT: Shot = Object.freeze({
  aim: 0,
  power: 0,
  outcome: OUTCOME_NONE,
  offset: 0,
  crossTick: NO_CROSSING,
  flightTicks: 0,
});

const clamp = (value: number, min: number, max: number): number => (value < min ? min : value > max ? max : value);

export function launchFor(aimInput: number, powerInput: number, wind: number): Launch {
  const aim = clamp(aimInput | 0, -AIM_MAX, AIM_MAX);
  const power = clamp(powerInput | 0, 0, POWER_MAX);
  return { aim, power, vx: aim * VX_GAIN, vy: -(VY_BASE + power * VY_GAIN), ax: wind * WIND_UNIT };
}

export function axisAt(p0: number, v0: number, a: number, n: number): number {
  return p0 + n * v0 + (a * n * (n + 1)) / 2;
}

// Floor of the square root of a non-negative 31-bit integer, digit by digit.
export function isqrt(value: number): number {
  let rest = value;
  let root = 0;
  let bit = 1 << 30;
  while (bit > rest) bit >>>= 2;
  while (bit !== 0) {
    if (rest >= root + bit) {
      rest -= root + bit;
      root = (root >>> 1) + bit;
    } else {
      root >>>= 1;
    }
    bit >>>= 2;
  }
  return root;
}

// First tick n >= 1 where p(n) >= plane right after a tick strictly above it (p < plane).
// With a > 0, q(n) = 2 * (p(n) - plane) = a n^2 + (2 v0 + a) n + 2 (p0 - plane) is convex:
// the ticks above the plane form one run around the apex, and the answer ends that run.
export function descendingCrossing(p0: number, v0: number, a: number, plane: number): number {
  const b = 2 * v0 + a;
  const c = 2 * (p0 - plane);
  const q = (n: number): number => a * n * n + b * n + c;
  const vertex = Math.floor(-b / (2 * a));
  const apex = vertex < 0 ? 0 : q(vertex + 1) < q(vertex) ? vertex + 1 : vertex;
  if (q(apex) >= 0) return NO_CROSSING;
  const root = Math.trunc((isqrt(b * b - 4 * a * c) - b) / (2 * a));
  let n = root > apex ? root : apex + 1;
  while (q(n) < 0) n++;
  return n;
}

export function classifyOffset(offset: number): Outcome {
  const distance = offset < 0 ? -offset : offset;
  if (distance <= CLEAN_HALF) return OUTCOME_CLEAN;
  return distance <= RIM_HALF ? OUTCOME_RIM : OUTCOME_MISS;
}

export function flightPosition(launch: Launch, n: number): { readonly x: number; readonly y: number } {
  return { x: axisAt(LAUNCH_X, launch.vx, launch.ax, n), y: axisAt(LAUNCH_Y, launch.vy, GRAVITY, n) };
}

function fallTicks(launch: Launch): number {
  return Math.min(descendingCrossing(LAUNCH_Y, launch.vy, GRAVITY, OFFSCREEN_Y), MAX_FLIGHT_TICKS);
}

export function resolveShot(couple: Couple, aimInput: number, powerInput: number): Shot {
  const launch = launchFor(aimInput, powerInput, couple.wind);
  const crossTick = descendingCrossing(LAUNCH_Y, launch.vy, GRAVITY, couple.boxTop);
  const base = { aim: launch.aim, power: launch.power, crossTick };
  if (crossTick === NO_CROSSING) {
    return { ...base, outcome: OUTCOME_MISS, offset: 0, flightTicks: fallTicks(launch) };
  }
  const offset = axisAt(LAUNCH_X, launch.vx, launch.ax, crossTick) - couple.boxX;
  const outcome = classifyOffset(offset);
  return { ...base, outcome, offset, flightTicks: outcome === OUTCOME_MISS ? fallTicks(launch) : crossTick };
}
