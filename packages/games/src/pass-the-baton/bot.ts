import { rngFromSeed, rngInt, sha256, utf8, type InputEvent, type RngState } from "@baton/engine";
import { idealTick, legActive, passTheBatonGame as game } from "./rules";
import { PASSES } from "./rules-content";
import { TAP } from "./rules-scoring";

export interface BotRun {
  readonly events: readonly InputEvent[];
  readonly ticks: number;
}

export interface NoisyOptions {
  readonly noiseSeed?: Uint8Array;
  readonly spread?: number;
}

// Triangular error on [-6, 6] ticks: about 41 ms of standard deviation, a steady human thumb.
export const DEFAULT_SPREAD = 6;
export const DEFAULT_NOISE_SEED: Uint8Array = sha256(utf8("pass-the-baton/noisy-bot/v1"));
const TAP_X = 180;
const TAP_Y = 320;
const PERFECT_OFFSETS: readonly number[] = Array.from({ length: PASSES }, () => 0);

function playOffsets(seed: Uint8Array, offsets: readonly number[]): BotRun {
  let state = game.init(seed);
  const events: InputEvent[] = [];
  while (!game.isOver(state)) {
    const target = Math.max(state.legStart, idealTick(state) + (offsets[state.pass] ?? 0));
    const batch: InputEvent[] = legActive(state) && state.tick === target ? [{ tick: state.tick, code: TAP, x: TAP_X, y: TAP_Y }] : [];
    events.push(...batch);
    state = game.step(state, batch);
  }
  return { events, ticks: state.tick };
}

// The reference run: one tap on the ideal tick of each leg, computed from the seed alone.
export function perfectBot(seed: Uint8Array): BotRun {
  return playOffsets(seed, PERFECT_OFFSETS);
}

// One timing error per leg, drawn from a fixed-seed PRNG that never sees the player seed.
export function timingErrors(noiseSeed: Uint8Array, spread: number): readonly number[] {
  let rng: RngState = rngFromSeed(noiseSeed);
  const errors: number[] = [];
  for (let i = 0; i < PASSES; i++) {
    const a = rngInt(rng, spread + 1);
    const b = rngInt(a.state, spread + 1);
    rng = b.state;
    errors.push(a.value + b.value - spread);
  }
  return errors;
}

export function noisyBot(seed: Uint8Array, options: NoisyOptions = {}): BotRun {
  const spread = options.spread ?? DEFAULT_SPREAD;
  if (!Number.isInteger(spread) || spread < 0) throw new RangeError(`noisyBot: spread ${spread} is not a non-negative integer`);
  return playOffsets(seed, timingErrors(options.noiseSeed ?? DEFAULT_NOISE_SEED, spread));
}
