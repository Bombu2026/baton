import { stateHash, type GameDefinition } from "./game";
import { isValidEvent, type InputEvent } from "./inputs";
import { err, ok, type Result } from "./result";

export type SimulateError =
  | "invalid-seed"
  | "ticks-out-of-range"
  | "too-many-events"
  | "invalid-event"
  | "ticks-not-monotonic"
  | "event-gap"
  | "event-after-end"
  | "invalid-score";

export interface SimulationResult<S> {
  readonly state: S;
  readonly score: number;
  readonly stateHash: string;
  readonly ticksRun: number;
}

const SEED_BYTES = 32;
const NO_EVENTS: readonly InputEvent[] = Object.freeze([]);

type Limits = Pick<GameDefinition<unknown>, "maxTicks" | "maxEvents" | "minEventGapTicks">;

export function checkEvents(limits: Limits, events: readonly InputEvent[], ticks: number): SimulateError | null {
  if (!Number.isInteger(ticks) || ticks < 0 || ticks > limits.maxTicks) return "ticks-out-of-range";
  if (events.length > limits.maxEvents) return "too-many-events";
  let previous: InputEvent | null = null;
  for (const event of events) {
    if (!isValidEvent(event)) return "invalid-event";
    if (previous !== null && event.tick < previous.tick) return "ticks-not-monotonic";
    if (previous !== null && event.tick - previous.tick < limits.minEventGapTicks) return "event-gap";
    if (event.tick >= ticks) return "event-after-end";
    previous = event;
  }
  return null;
}

export function simulate<S>(
  def: GameDefinition<S>,
  seed: Uint8Array,
  events: readonly InputEvent[],
  ticks: number,
): Result<SimulationResult<S>, SimulateError> {
  if (seed.length !== SEED_BYTES) return err("invalid-seed");
  const invalid = checkEvents(def, events, ticks);
  if (invalid !== null) return err(invalid);
  let state = def.init(seed);
  let tick = 0;
  let next = 0;
  while (tick < ticks && !def.isOver(state)) {
    const start = next;
    while (next < events.length && events[next]!.tick === tick) next++;
    state = def.step(state, start === next ? NO_EVENTS : events.slice(start, next));
    tick++;
  }
  if (next < events.length) return err("event-after-end");
  const score = def.score(state);
  if (!Number.isSafeInteger(score) || score < 0) return err("invalid-score");
  return ok({ state, score, stateHash: stateHash(def, state), ticksRun: tick });
}
