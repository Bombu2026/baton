import { rngFromSeed, rngInt, type InputEvent, type RngState } from "@baton/engine";
import { planTaps, probeOf, type PlanOptions } from "./planner";
import { FLIGHT_TICKS, helicopterMoneyGame as game, stepHeli, TAP, type HeliState } from "./rules";
import { WALL_SPACING } from "./rules-world";

export interface BotRun {
  readonly events: readonly InputEvent[];
  readonly ticks: number;
}

const FULL_BUDGET = 200_000;
const NOISY_BUDGET = 3_000;
// About two partitions ahead: a partition passes every WALL_SPACING / 2 ticks.
const NOISY_HORIZON = WALL_SPACING + 40;
const FALLBACK_DELAY = 18;
const MAX_START_DELAY = 30;
const DEFAULT_JITTER = 2;

const tap = (tick: number): InputEvent => ({ tick, code: TAP, x: 0, y: 0 });

function plan(state: HeliState, horizon: number, budget: number): readonly number[] | null {
  const strict: PlanOptions = { horizon, strict: true, budget };
  return planTaps(probeOf(state), state.heights, strict) ?? planTaps(probeOf(state), state.heights, { ...strict, strict: false });
}

function finalTick(start: HeliState, events: readonly InputEvent[]): number {
  let state = start;
  let next = 0;
  while (!game.isOver(state)) {
    const due = next < events.length && events[next]!.tick === state.tick;
    state = stepHeli(state, due ? [events[next]!] : []);
    if (due) next++;
  }
  return state.tick;
}

// Taps right away, then follows a full plan to the end of the flight. Null if no plan was found.
export function planFlight(start: HeliState): readonly InputEvent[] | null {
  const flightTicks = plan(start, FLIGHT_TICKS, FULL_BUDGET);
  if (flightTicks === null) return null;
  return flightTicks.map((f) => tap(start.tick + f - start.flightTicks));
}

export function referenceBot(seed: Uint8Array): BotRun {
  const start = game.init(seed);
  const events = planFlight(start) ?? [];
  return { events, ticks: finalTick(start, events) };
}

function delayOf(taps: readonly number[], toHorizon: number): number {
  const [now, next] = taps;
  return next === undefined || now === undefined ? toHorizon : next - now;
}

// Taps now when the best plan starts now. Centered plans come first. Null means "wait one more tick".
function nextDelay(state: HeliState, margin: number): number | null {
  const horizon = Math.min(FLIGHT_TICKS, state.flightTicks + NOISY_HORIZON);
  const root = probeOf(state);
  for (const strict of [true, false]) {
    const taps = planTaps(root, state.heights, { horizon, strict, budget: NOISY_BUDGET, mayWait: true, margin });
    if (taps === null) continue;
    return taps[0] === root.f ? delayOf(taps, horizon - state.flightTicks) : null;
  }
  return FALLBACK_DELAY;
}

interface Noise {
  readonly value: number;
  readonly rng: RngState;
}

function jitter(rng: RngState, amplitude: number): Noise {
  if (amplitude <= 0) return { value: 0, rng };
  const draw = rngInt(rng, 2 * amplitude + 1);
  return { value: draw.value - amplitude, rng: draw.state };
}

// Plans a short way ahead, keeps a slack equal to its noise, then taps a little early or late as a
// hand does. Before each tap it checks that tapping now still leads somewhere, else it waits a tick.
export function noisyBot(seed: Uint8Array, botSeed: Uint8Array, jitterTicks = DEFAULT_JITTER): BotRun {
  let state = game.init(seed);
  let rng = rngFromSeed(botSeed);
  const start = jitterTicks > 0 ? rngInt(rng, MAX_START_DELAY) : { value: 0, state: rng };
  rng = start.state;
  let nextTap = start.value;
  const events: InputEvent[] = [];
  while (!game.isOver(state)) {
    const delay = state.tick === nextTap ? nextDelay(state, jitterTicks) : null;
    if (delay === null) {
      if (state.tick === nextTap) nextTap += 1;
      state = stepHeli(state, []);
      continue;
    }
    const noise = jitter(rng, jitterTicks);
    rng = noise.rng;
    nextTap = state.tick + Math.max(game.minEventGapTicks, delay + noise.value);
    events.push(tap(state.tick));
    state = stepHeli(state, [tap(state.tick)]);
  }
  return { events, ticks: state.tick };
}
