// Replays a scripted run the way the host loop does: fixed 60 Hz ticks, display frames on their
// own clock, alpha for interpolation, then the outro once the game is over.

import { stepsDue, type InputEvent, type RenderFrame } from "@baton/engine";
import { helicopterMoneyGame as game, type HeliState } from "../rules";

export interface FrameScript {
  readonly states: readonly HeliState[];
  readonly events: readonly InputEvent[];
  /** Display frames per second. 60 gives one tick per frame, 120 shows the interpolation. */
  readonly fps: number;
  readonly outroMs: number;
}

const EMPTY: readonly HeliState[] = Object.freeze([]);
const NO_INPUTS: readonly InputEvent[] = Object.freeze([]);

/** Every display frame of the run, oldest first, then the outro frames. */
export function* framesOf(script: FrameScript): Generator<RenderFrame<HeliState>> {
  const { states, events, fps } = script;
  const last = states.length - 1;
  const dt = 1000 / fps;
  const tickMs = 1000 / game.tickRate;
  let tick = 0;
  let carry = 0;
  let time = 0;
  let previous = states[0]!;
  yield frame(states[0]!, states[0]!, states[0]!, EMPTY, NO_INPUTS, 0, 0, 0, 0, false, 0);
  while (tick < last) {
    time += dt;
    const due = stepsDue(carry + dt, game.tickRate);
    carry = due.remainderMs;
    const before = states[tick]!;
    const to = Math.min(last, tick + due.steps);
    const steps = states.slice(tick + 1, to + 1);
    const inputs = events.filter((e) => e.tick >= tick && e.tick < to);
    if (steps.length > 0) previous = steps.length >= 2 ? steps[steps.length - 2]! : before;
    tick = to;
    const finished = tick >= last;
    yield frame(states[tick]!, previous, before, steps, inputs, tick, finished ? 1 : Math.min(1, carry / tickMs), time, dt, finished, 0);
  }
  const end = states[last]!;
  for (let ms = dt; ms <= script.outroMs + dt; ms += dt) {
    time += dt;
    yield frame(end, previous, end, EMPTY, NO_INPUTS, last, 1, time, dt, true, ms);
  }
}

function frame(
  state: HeliState,
  previous: HeliState,
  before: HeliState,
  steps: readonly HeliState[],
  inputs: readonly InputEvent[],
  tick: number,
  alpha: number,
  timeMs: number,
  dtMs: number,
  finished: boolean,
  finishedForMs: number,
): RenderFrame<HeliState> {
  return { state, previous, before, steps, inputs, tick, alpha, timeMs, dtMs, finished, finishedForMs };
}
