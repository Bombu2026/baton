import { toHex } from "./bytes";
import type { InputEvent } from "./inputs";
import { sha256 } from "./sha256";

export interface GameDefinition<S> {
  readonly id: string;
  readonly version: number;
  readonly tickRate: number;
  readonly maxTicks: number;
  readonly maxScore: number;
  readonly minEventGapTicks: number;
  readonly maxEvents: number;
  init(seed: Uint8Array): S;
  step(state: S, events: readonly InputEvent[]): S;
  isOver(state: S): boolean;
  score(state: S): number;
  serialize(state: S): Int32Array;
}

export type GameRegistry = ReadonlyMap<string, GameDefinition<unknown>>;

export function engineId(def: Pick<GameDefinition<unknown>, "id" | "version">): string {
  return `${def.id}@${def.version}`;
}

export function createRegistry(defs: readonly GameDefinition<unknown>[]): GameRegistry {
  const registry = new Map<string, GameDefinition<unknown>>();
  for (const def of defs) {
    if (registry.has(def.id)) throw new Error(`createRegistry: duplicate game id "${def.id}"`);
    registry.set(def.id, def);
  }
  return registry;
}

export function int32ToLeBytes(words: Int32Array): Uint8Array {
  const out = new Uint8Array(words.length * 4);
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    out[i * 4] = w & 255;
    out[i * 4 + 1] = (w >>> 8) & 255;
    out[i * 4 + 2] = (w >>> 16) & 255;
    out[i * 4 + 3] = w >>> 24;
  }
  return out;
}

export function stateHash<S>(def: GameDefinition<S>, state: S): string {
  return toHex(sha256(int32ToLeBytes(def.serialize(state))));
}
