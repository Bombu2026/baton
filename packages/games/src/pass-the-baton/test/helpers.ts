import {
  APP_SALT_DEV,
  daySeed,
  playerSeed,
  sha256,
  simulate,
  utf8,
  type InputEvent,
  type SimulationResult,
} from "@baton/engine";
import { passTheBatonGame, type PassState } from "../rules";
import { TAP } from "../rules-scoring";

const TEST_DAY = 20_430;

export function seedOf(index: number): Uint8Array {
  return sha256(utf8(`pass-the-baton/test/${index}`));
}

export function playerSeedOf(index: number): Uint8Array {
  return playerSeed(daySeed(TEST_DAY, APP_SALT_DEV), sha256(utf8(`pass-the-baton/player/${index}`)));
}

export function tapEvent(tick: number, code = TAP): InputEvent {
  return { tick, code, x: 180, y: 320 };
}

export function replay(seed: Uint8Array, events: readonly InputEvent[]): SimulationResult<PassState> {
  const run = simulate(passTheBatonGame, seed, events, passTheBatonGame.maxTicks);
  if (!run.ok) throw new Error(`simulate failed: ${run.error}`);
  return run.value;
}

export function advanceTo(state: PassState, tick: number): PassState {
  let current = state;
  while (current.tick < tick) current = passTheBatonGame.step(current, []);
  return current;
}

export function tapAt(state: PassState, tick: number, code = TAP): PassState {
  return passTheBatonGame.step(advanceTo(state, tick), [tapEvent(tick, code)]);
}

export function withLegs(approaches: readonly number[], halfWidths: readonly number[]): PassState {
  const base = passTheBatonGame.init(seedOf(0));
  const fill = (values: readonly number[], size: number): readonly number[] =>
    Array.from({ length: size }, (_, i) => values[i % values.length]!);
  return { ...base, approaches: fill(approaches, base.approaches.length), halfWidths: fill(halfWidths, base.halfWidths.length) };
}

export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}

export function percentile(sorted: readonly number[], fraction: number): number {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(fraction * (sorted.length - 1))));
  return sorted[index]!;
}
