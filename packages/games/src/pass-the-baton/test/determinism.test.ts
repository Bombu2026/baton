import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { base64UrlDecode, decodeInputs, fromHex, stateHash, type InputEvent } from "@baton/engine";
import { noisyBot, perfectBot } from "../bot";
import { passTheBatonGame as game } from "../rules";
import { replay, seedOf } from "./helpers";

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

const isVector = (value: unknown): value is Vector => {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return ["name", "seed", "inputs", "stateHash"].every((k) => typeof v[k] === "string") &&
    Number.isInteger(v.ticks) && Number.isInteger(v.score);
};

function loadVectors(): VectorFile {
  const parsed: unknown = JSON.parse(readFileSync(join(import.meta.dir, "..", "vectors.json"), "utf8"));
  if (typeof parsed !== "object" || parsed === null) throw new Error("vectors.json: not an object");
  const file = parsed as Record<string, unknown>;
  const list = file.vectors;
  if (typeof file.engine !== "string" || !Array.isArray(list) || !list.every(isVector)) {
    throw new Error("vectors.json: unexpected shape");
  }
  return { engine: file.engine, vectors: list };
}

const vectors = loadVectors();

function decodeVector(vector: Vector): { seed: Uint8Array; events: readonly InputEvent[] } {
  const seed = fromHex(vector.seed);
  const bytes = base64UrlDecode(vector.inputs);
  if (!seed.ok || !bytes.ok) throw new Error(`vector ${vector.name}: bad encoding`);
  const events = decodeInputs(bytes.value);
  if (!events.ok) throw new Error(`vector ${vector.name}: ${events.error}`);
  return { seed: seed.value, events: events.value };
}

describe("determinism", () => {
  test("same seed and same inputs give the same stateHash", () => {
    for (let i = 0; i < 20; i++) {
      const seed = seedOf(i);
      const events = noisyBot(seed).events;
      expect(replay(seed, events).stateHash).toBe(replay(seed, events).stateHash);
    }
  });

  test("the hash follows the dealt content: two seeds never share a hash", () => {
    const hashes = new Set(Array.from({ length: 50 }, (_, i) => replay(seedOf(i), perfectBot(seedOf(i)).events).stateHash));
    expect(hashes.size).toBe(50);
  });

  test("stateHash of the initial state depends on the seed only", () => {
    expect(stateHash(game, game.init(seedOf(1)))).toBe(stateHash(game, game.init(seedOf(1))));
    expect(stateHash(game, game.init(seedOf(1)))).not.toBe(stateHash(game, game.init(seedOf(2))));
  });
});

describe("vectors.json", () => {
  const list: readonly Vector[] = vectors.vectors;

  test("pins the engine id and at least three games", () => {
    expect(vectors.engine).toBe(`${game.id}@${game.version}`);
    expect(list.length).toBeGreaterThanOrEqual(3);
  });

  test("every frozen game replays to its score and stateHash", () => {
    for (const vector of list) {
      const { seed, events } = decodeVector(vector);
      const run = replay(seed, events);
      expect({ name: vector.name, score: run.score, hash: run.stateHash }).toEqual({
        name: vector.name,
        score: vector.score,
        hash: vector.stateHash,
      });
      expect(vector.ticks).toBe(game.maxTicks);
    }
  });

  test("covers a perfect run, a human-like run and an idle run", () => {
    const scores = list.map((v) => v.score);
    expect(scores).toContain(game.maxScore);
    expect(scores).toContain(0);
    expect(scores.some((s) => s > 0 && s < game.maxScore)).toBe(true);
  });
});
