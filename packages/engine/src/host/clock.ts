import { MAX_STEPS_PER_FRAME } from "./constants";

export interface StepsDue {
  readonly steps: number;
  readonly remainderMs: number;
}

const MS_PER_SECOND = 1000;

// Fixed-step accumulator. A frame never runs more than MAX_STEPS_PER_FRAME ticks; any backlog
// beyond that is dropped, so a stalled tab slows the game instead of fast-forwarding it.
export function stepsDue(accumulatedMs: number, tickRate: number): StepsDue {
  if (!(tickRate > 0) || !Number.isFinite(tickRate)) throw new RangeError(`stepsDue: bad tick rate ${tickRate}`);
  if (!Number.isFinite(accumulatedMs) || accumulatedMs <= 0) return { steps: 0, remainderMs: 0 };
  const tickMs = MS_PER_SECOND / tickRate;
  const steps = Math.floor(accumulatedMs / tickMs);
  if (steps > MAX_STEPS_PER_FRAME) return { steps: MAX_STEPS_PER_FRAME, remainderMs: 0 };
  return { steps, remainderMs: accumulatedMs - steps * tickMs };
}
