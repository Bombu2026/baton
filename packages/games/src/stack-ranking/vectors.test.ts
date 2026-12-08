import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { base64UrlDecode, decodeInputs, engineId, fromHex, simulate } from "@baton/engine";
import { stackRankingGame as game } from "./rules";
import { unwrap } from "./test-helpers";

interface Vector {
  readonly name: string;
  readonly seed: string;
  readonly ticks: number;
  readonly inputs: string;
  readonly score: number;
  readonly stateHash: string;
}

interface VectorFile {
  readonly engine: string;
  readonly vectors: readonly Vector[];
}

const isVector = (v: unknown): v is Vector => {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r["name"] === "string" &&
    typeof r["seed"] === "string" &&
    typeof r["ticks"] === "number" &&
    typeof r["inputs"] === "string" &&
    typeof r["score"] === "number" &&
    typeof r["stateHash"] === "string"
  );
};

function load(): VectorFile {
  const raw: unknown = JSON.parse(readFileSync(join(import.meta.dir, "vectors.json"), "utf8"));
  if (typeof raw !== "object" || raw === null) throw new Error("vectors.json: not an object");
  const r = raw as Record<string, unknown>;
  const vectors = r["vectors"];
  if (typeof r["engine"] !== "string" || !Array.isArray(vectors) || !vectors.every(isVector)) {
    throw new Error("vectors.json: bad shape");
  }
  return { engine: r["engine"], vectors };
}

describe("frozen vectors", () => {
  const file = load();

  test("target this engine and hold at least three games", () => {
    expect(file.engine).toBe(engineId(game));
    expect(file.vectors.length).toBeGreaterThanOrEqual(3);
    expect(new Set(file.vectors.map((v) => v.stateHash)).size).toBe(file.vectors.length);
  });

  for (const vector of file.vectors) {
    test(`replays "${vector.name}" to the same score and stateHash`, () => {
      const seed = unwrap(fromHex(vector.seed));
      const events = unwrap(decodeInputs(unwrap(base64UrlDecode(vector.inputs))));
      const run = unwrap(simulate(game, seed, events, vector.ticks));
      expect(run.ticksRun).toBe(vector.ticks);
      expect(run.score).toBe(vector.score);
      expect(run.stateHash).toBe(vector.stateHash);
    });
  }
});
