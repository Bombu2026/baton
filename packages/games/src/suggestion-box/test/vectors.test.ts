import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { base64UrlDecode, decodeInputs, engineId, fromHex, simulate, type Result } from "@baton/engine";
import { suggestionBoxGame as game } from "../rules";

interface Vector {
  readonly name: string;
  readonly seed: string;
  readonly ticks: number;
  readonly inputs: string;
  readonly score: number;
  readonly stateHash: string;
}

const isVector = (v: unknown): v is Vector => {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.name === "string" &&
    typeof r.seed === "string" &&
    typeof r.ticks === "number" &&
    typeof r.inputs === "string" &&
    typeof r.score === "number" &&
    typeof r.stateHash === "string"
  );
};

function load(): { readonly engine: string; readonly vectors: readonly Vector[] } {
  const raw: unknown = JSON.parse(readFileSync(join(import.meta.dir, "..", "vectors.json"), "utf8"));
  if (typeof raw !== "object" || raw === null) throw new Error("vectors.json: not an object");
  const { engine, vectors } = raw as Record<string, unknown>;
  if (typeof engine !== "string" || !Array.isArray(vectors) || !vectors.every(isVector)) {
    throw new Error("vectors.json: unexpected shape");
  }
  return { engine, vectors };
}

const unwrap = <T, E>(r: Result<T, E>): T => {
  if (!r.ok) throw new Error(`unexpected error: ${String(r.error)}`);
  return r.value;
};

describe("frozen vectors", () => {
  const file = load();

  test("target this engine and hold at least three games", () => {
    expect(file.engine).toBe(engineId(game));
    expect(file.vectors.length).toBeGreaterThanOrEqual(3);
    expect(new Set(file.vectors.map((v) => v.score)).size).toBeGreaterThanOrEqual(3);
  });

  for (const vector of file.vectors) {
    test(`replays "${vector.name}" to the same score and state hash`, () => {
      const events = unwrap(decodeInputs(unwrap(base64UrlDecode(vector.inputs))));
      const result = unwrap(simulate(game, unwrap(fromHex(vector.seed)), events, vector.ticks));
      expect(result.ticksRun).toBe(vector.ticks);
      expect(result.score).toBe(vector.score);
      expect(result.stateHash).toBe(vector.stateHash);
      expect(game.isOver(result.state)).toBe(true);
    });
  }
});
