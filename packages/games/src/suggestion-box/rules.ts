import { rngFromSeed, rngInt, shuffle, type GameDefinition, type InputEvent, type RngState } from "@baton/engine";
import { COUPLES, OFFSET_MAX, THROWS } from "./rules-content";
import { MAX_FLIGHT_TICKS, NO_SHOT, OUTCOME_TIMEOUT, resolveShot, type Couple, type Shot } from "./rules-physics";
import { applyOutcome, EMPTY_TALLY, MAX_SCORE, type Tally } from "./rules-score";

export const SUGGESTION_BOX_ID = "suggestion-box";
export const CODE_THROW = 1;

export const PHASE_AIM = 0;
export const PHASE_FLIGHT = 1;
export const PHASE_RESULT = 2;
export const PHASE_OVER = 3;
export type Phase = typeof PHASE_AIM | typeof PHASE_FLIGHT | typeof PHASE_RESULT | typeof PHASE_OVER;

// Human limits: no throw is read in the first 0.3 s after the box moves, and an unthrown
// baton is lost after 5 s. The result stays on screen 0.7 s.
export const MIN_AIM_TICKS = 18;
export const AIM_TIMEOUT_TICKS = 300;
export const RESULT_TICKS = 42;
const MIN_EVENT_GAP_TICKS = 10;
const MAX_EVENTS = 200;

export interface SuggestionState {
  readonly tick: number;
  readonly phase: Phase;
  readonly phaseTick: number;
  readonly throwIndex: number;
  readonly order: readonly number[];
  /** Sideways shift of each throw's box, in 1/256 px, drawn from the seed after the order. */
  readonly offsets: readonly number[];
  readonly tally: Tally;
  readonly shot: Shot;
  readonly lastPoints: number;
}

export function currentCouple(state: SuggestionState): Couple {
  const base = COUPLES[state.order[state.throwIndex]!]!;
  return { ...base, boxX: base.boxX + state.offsets[state.throwIndex]! };
}

export function throwsLeft(state: SuggestionState): number {
  if (state.phase === PHASE_OVER) return 0;
  return THROWS - state.throwIndex - (state.phase === PHASE_AIM ? 0 : 1);
}

// One draw per throw, uniform over the 2 * OFFSET_MAX + 1 sub-pixel positions.
function drawOffsets(rng: RngState): readonly number[] {
  const offsets: number[] = [];
  let current = rng;
  for (let i = 0; i < THROWS; i++) {
    const draw = rngInt(current, 2 * OFFSET_MAX + 1);
    current = draw.state;
    offsets.push(draw.value - OFFSET_MAX);
  }
  return offsets;
}

function init(seed: Uint8Array): SuggestionState {
  const dealt = shuffle(rngFromSeed(seed), [...COUPLES.keys()]);
  const offsets = drawOffsets(dealt.state);
  return { tick: 0, phase: PHASE_AIM, phaseTick: 0, throwIndex: 0, order: dealt.items, offsets, tally: EMPTY_TALLY, shot: NO_SHOT, lastPoints: 0 };
}

function applyEvent(state: SuggestionState, event: InputEvent): SuggestionState {
  if (event.code !== CODE_THROW || state.phase !== PHASE_AIM) return state;
  if (state.tick - state.phaseTick < MIN_AIM_TICKS) return state;
  const shot = resolveShot(currentCouple(state), event.x, event.y);
  return { ...state, phase: PHASE_FLIGHT, phaseTick: state.tick + 1, shot };
}

function settle(state: SuggestionState, shot: Shot): SuggestionState {
  const { tally, points } = applyOutcome(state.tally, shot.outcome);
  return { ...state, phase: PHASE_RESULT, phaseTick: state.tick, shot, tally, lastPoints: points };
}

const TIMEOUT_SHOT: Shot = Object.freeze({ ...NO_SHOT, outcome: OUTCOME_TIMEOUT });

function nextThrow(state: SuggestionState): SuggestionState {
  if (state.throwIndex + 1 >= THROWS) return { ...state, phase: PHASE_OVER, phaseTick: state.tick };
  return { ...state, phase: PHASE_AIM, phaseTick: state.tick, throwIndex: state.throwIndex + 1 };
}

function advanceTimers(state: SuggestionState): SuggestionState {
  const elapsed = state.tick - state.phaseTick;
  if (state.phase === PHASE_AIM) return elapsed >= AIM_TIMEOUT_TICKS ? settle(state, TIMEOUT_SHOT) : state;
  if (state.phase === PHASE_FLIGHT) return elapsed >= state.shot.flightTicks ? settle(state, state.shot) : state;
  // PHASE_RESULT: step never advances a finished game.
  return elapsed >= RESULT_TICKS ? nextThrow(state) : state;
}

function step(state: SuggestionState, events: readonly InputEvent[]): SuggestionState {
  if (state.phase === PHASE_OVER) return state;
  const thrown = events.reduce(applyEvent, state);
  return advanceTimers({ ...thrown, tick: thrown.tick + 1 });
}

function serialize(state: SuggestionState): Int32Array {
  const { tally, shot } = state;
  return Int32Array.of(
    state.tick,
    state.phase,
    state.phaseTick,
    state.throwIndex,
    tally.score,
    tally.streak,
    tally.cleans,
    tally.rims,
    tally.misses,
    shot.aim,
    shot.power,
    shot.outcome,
    shot.offset,
    shot.crossTick,
    shot.flightTicks,
    state.lastPoints,
    ...state.order,
    ...state.offsets,
  );
}

export const suggestionBoxGame: GameDefinition<SuggestionState> = {
  id: SUGGESTION_BOX_ID,
  version: 2,
  tickRate: 60,
  maxTicks: THROWS * (AIM_TIMEOUT_TICKS + MAX_FLIGHT_TICKS + RESULT_TICKS),
  maxScore: MAX_SCORE,
  minEventGapTicks: MIN_EVENT_GAP_TICKS,
  maxEvents: MAX_EVENTS,
  init,
  step,
  isOver: (state) => state.phase === PHASE_OVER,
  score: (state) => state.tally.score,
  serialize,
};
