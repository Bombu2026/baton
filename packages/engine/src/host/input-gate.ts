import { MAX_CODE, MAX_COORD, MIN_COORD, type InputEvent } from "../core/inputs";

export interface InputGate {
  readonly events: readonly InputEvent[];
}

export interface GateLimits {
  readonly minEventGapTicks: number;
  readonly maxEvents: number;
  readonly maxTicks: number;
}

export const EMPTY_GATE: InputGate = Object.freeze({ events: Object.freeze([]) });

const toCoord = (value: number): number => Math.min(MAX_COORD, Math.max(MIN_COORD, Math.round(value))) | 0;

// Applies the engine limits where the input is captured, so a live game never records
// an input that the verifier would reject. Returns the same gate when the input is dropped.
export function gateInput(gate: InputGate, limits: GateLimits, tick: number, code: number, x: number, y: number): InputGate {
  if (!Number.isInteger(code) || code < 0 || code > MAX_CODE) return gate;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return gate;
  if (tick >= limits.maxTicks || gate.events.length >= limits.maxEvents) return gate;
  const last = gate.events[gate.events.length - 1];
  if (last !== undefined && tick - last.tick < limits.minEventGapTicks) return gate;
  return { events: [...gate.events, { tick, code, x: toCoord(x), y: toCoord(y) }] };
}
