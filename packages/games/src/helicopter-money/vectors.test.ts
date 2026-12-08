import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { base64UrlDecode, decodeInputs, engineId, fromHex, simulate } from "@baton/engine";
import { helicopterMoneyGame as game } from "./rules";

interface Vector {
  readonly name: string;
  readonly seed: string;
  readonly inputs: string;
  readonly ticks: number;
  readonly score: number;
  readonly stateHash: string;
}

interface VectorFile {
  readonly engine: string;
  readonly vectors: readonly Vector[];
}

const file = JSON.parse(readFileSync(join(import.meta.dir, "vectors.json"), "utf8")) as VectorFile;

function unwrap<T, E>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E }): T {
  if (!result.ok) throw new Error(`unexpected error: ${String(result.error)}`);
  return result.value;
}

describe("frozen vectors", () => {
  test("belong to this engine and cover at least three games", () => {
    expect(file.engine).toBe(engineId(game));
    expect(file.vectors.length).toBeGreaterThanOrEqual(3);
    expect(new Set(file.vectors.map((v) => v.score)).size).toBeGreaterThanOrEqual(3);
  });

  test("replay to the same score and state hash", () => {
    for (const vector of file.vectors) {
      const seed = unwrap(fromHex(vector.seed));
      const events = unwrap(decodeInputs(unwrap(base64UrlDecode(vector.inputs))));
      const run = unwrap(simulate(game, seed, events, vector.ticks));
      expect({ name: vector.name, score: run.score, hash: run.stateHash, ticks: run.ticksRun }).toEqual({
        name: vector.name,
        score: vector.score,
        hash: vector.stateHash,
        ticks: vector.ticks,
      });
    }
  });
});
