import { rngFromSeed, rngInt, sha256, utf8, type InputEvent, type RngState } from "@baton/engine";
import { CODE_THROW } from "../rules";

export const seedFor = (label: string | number): Uint8Array => sha256(utf8(`suggestion-box/test/${label}`));

export const throwAt = (tick: number, aim: number, power: number, code = CODE_THROW): InputEvent => ({
  tick,
  code,
  x: aim,
  y: power,
});

export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}

export interface Draws {
  next(n: number): number;
  between(min: number, max: number): number;
}

export function draws(label: string): Draws {
  let state: RngState = rngFromSeed(sha256(utf8(`suggestion-box/draws/${label}`)));
  const next = (n: number): number => {
    const draw = rngInt(state, n);
    state = draw.state;
    return draw.value;
  };
  return { next, between: (min, max) => min + next(max - min + 1) };
}
