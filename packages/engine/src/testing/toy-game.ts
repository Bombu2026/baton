import type { GameDefinition } from "../core/game";
import type { InputEvent } from "../core/inputs";
import { rngFromSeed, rngInt, type RngState } from "../core/rng";

export const TOY_TAP = 1;
export const TOY_WIDTH = 360;
export const TOY_HEIGHT = 640;
export const TOY_HALF = 40;
const DURATION_TICKS = 600;
const MIN_LIFE_TICKS = 30;
const LIFE_SPREAD_TICKS = 60;

export interface ToyState {
  readonly tick: number;
  readonly rng: RngState;
  readonly targetX: number;
  readonly targetY: number;
  readonly expiresAt: number;
  readonly hits: number;
  readonly misses: number;
  readonly expired: number;
}

function spawn(state: ToyState, tick: number): ToyState {
  const x = rngInt(state.rng, TOY_WIDTH - 2 * TOY_HALF);
  const y = rngInt(x.state, TOY_HEIGHT - 2 * TOY_HALF);
  const life = rngInt(y.state, LIFE_SPREAD_TICKS);
  return {
    ...state,
    rng: life.state,
    targetX: TOY_HALF + x.value,
    targetY: TOY_HALF + y.value,
    expiresAt: tick + MIN_LIFE_TICKS + life.value,
  };
}

function applyTap(state: ToyState, event: InputEvent): ToyState {
  if (event.code !== TOY_TAP) return state;
  const inside = Math.abs(event.x - state.targetX) <= TOY_HALF && Math.abs(event.y - state.targetY) <= TOY_HALF;
  return inside ? spawn({ ...state, hits: state.hits + 1 }, state.tick) : { ...state, misses: state.misses + 1 };
}

export const toyGame: GameDefinition<ToyState> = {
  id: "toy-taps",
  version: 1,
  tickRate: 60,
  maxTicks: DURATION_TICKS,
  maxScore: 100,
  minEventGapTicks: 6,
  maxEvents: 100,
  init: (seed) =>
    spawn(
      { tick: 0, rng: rngFromSeed(seed), targetX: 0, targetY: 0, expiresAt: 0, hits: 0, misses: 0, expired: 0 },
      0,
    ),
  step: (state, events) => {
    const tapped = events.reduce(applyTap, state);
    const advanced = { ...tapped, tick: tapped.tick + 1 };
    return advanced.tick >= advanced.expiresAt
      ? spawn({ ...advanced, expired: advanced.expired + 1 }, advanced.tick)
      : advanced;
  },
  isOver: (state) => state.tick >= DURATION_TICKS,
  score: (state) => state.hits,
  serialize: (state) =>
    Int32Array.of(
      state.tick,
      state.rng[0],
      state.rng[1],
      state.rng[2],
      state.rng[3],
      state.targetX,
      state.targetY,
      state.expiresAt,
      state.hits,
      state.misses,
      state.expired,
    ),
};
