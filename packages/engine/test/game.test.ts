import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { createRegistry, engineId, stateHash } from "../src/core/game";
import { simulate } from "../src/core/simulate";
import { sha256 } from "../src/core/sha256";
import { utf8 } from "../src/core/bytes";
import { TOY_TAP, toyGame, type ToyState } from "../src/testing/toy-game";
import { toyBot } from "../src/testing/toy-bot";
import { probeGame } from "./probe-game";
import { unwrap } from "./helpers";

const seedOf = (label: string): Uint8Array => sha256(utf8(label));

describe("stateHash and registry", () => {
  test("hashes serialize() as little-endian int32 words", () => {
    const def = probeGame(10, { serialize: () => Int32Array.of(1, -1, 0x01020304) });
    const bytes = new Uint8Array([1, 0, 0, 0, 255, 255, 255, 255, 4, 3, 2, 1]);
    const expected = createHash("sha256").update(bytes).digest("hex");
    expect(stateHash(def, { tick: 0, seen: 0, trace: 0 })).toBe(expected);
  });

  test("names the engine as id@version", () => {
    expect(engineId(toyGame)).toBe("toy-taps@1");
  });

  test("indexes definitions by id and refuses duplicates", () => {
    const registry = createRegistry([toyGame, probeGame(5)]);
    expect(registry.get("toy-taps")).toBe(toyGame);
    expect(registry.get("probe")?.id).toBe("probe");
    expect(registry.size).toBe(2);
    expect(() => createRegistry([toyGame, toyGame])).toThrow();
  });
});

describe("toy game", () => {
  const seed = seedOf("toy/1");
  const freeze = (s: ToyState): ToyState => {
    Object.freeze(s.rng);
    return Object.freeze(s);
  };

  test("starts with a target inside the logical area", () => {
    const s = toyGame.init(seed);
    expect(s.tick).toBe(0);
    expect(s.targetX).toBeGreaterThanOrEqual(40);
    expect(s.targetX).toBeLessThan(320);
    expect(s.targetY).toBeGreaterThanOrEqual(40);
    expect(s.targetY).toBeLessThan(600);
    expect(s.expiresAt).toBeGreaterThanOrEqual(30);
    expect(s.expiresAt).toBeLessThan(90);
    expect(toyGame.init(seed)).toEqual(s);
  });

  test("scores a tap on the target and respawns it", () => {
    const s = freeze(toyGame.init(seed));
    const next = toyGame.step(s, [{ tick: 0, code: TOY_TAP, x: s.targetX + 40, y: s.targetY - 40 }]);
    expect(next.hits).toBe(1);
    expect(next.misses).toBe(0);
    expect(next.tick).toBe(1);
    expect(toyGame.score(next)).toBe(1);
    expect([next.targetX, next.targetY]).not.toEqual([s.targetX, s.targetY]);
  });

  test("counts a tap outside the target as a miss and ignores other codes", () => {
    const s = freeze(toyGame.init(seed));
    const missed = toyGame.step(s, [{ tick: 0, code: TOY_TAP, x: s.targetX + 41, y: s.targetY }]);
    expect(missed.misses).toBe(1);
    expect(missed.hits).toBe(0);
    const ignored = toyGame.step(s, [{ tick: 0, code: 9, x: s.targetX, y: s.targetY }]);
    expect(ignored.hits + ignored.misses).toBe(0);
  });

  test("respawns an expired target", () => {
    let s = toyGame.init(seed);
    const firstExpiry = s.expiresAt;
    while (s.tick < firstExpiry) s = toyGame.step(s, []);
    expect(s.expired).toBe(1);
    expect(s.expiresAt).toBeGreaterThan(firstExpiry);
  });

  test("ends after 600 ticks and serializes to int32 words", () => {
    const run = unwrap(simulate(toyGame, seed, [], 600));
    expect(run.ticksRun).toBe(600);
    expect(toyGame.isOver(run.state)).toBe(true);
    const words = toyGame.serialize(run.state);
    expect(words).toBeInstanceOf(Int32Array);
    expect(words.length).toBe(11);
    expect(words[0]).toBe(600);
  });

  test("a perfect bot scores within maxScore and a lazy bot scores less", () => {
    const perfect = toyBot(seed, seedOf("bot/a"), 100);
    const lazy = toyBot(seed, seedOf("bot/b"), 20);
    const best = unwrap(simulate(toyGame, seed, perfect.events, perfect.ticks)).score;
    const worst = unwrap(simulate(toyGame, seed, lazy.events, lazy.ticks)).score;
    expect(best).toBeGreaterThan(worst);
    expect(best).toBeLessThanOrEqual(toyGame.maxScore);
    expect(perfect.events.length).toBeLessThanOrEqual(toyGame.maxEvents);
  });
});
