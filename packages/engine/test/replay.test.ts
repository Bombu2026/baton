import { describe, expect, test } from "bun:test";
import { createReplay, MAX_REPLAY_BYTES, parseReplay, serializeReplay, type Replay } from "../src/core/replay";
import { encodeInputs } from "../src/core/inputs";
import { base64UrlEncode } from "../src/core/base64url";
import { toyGame } from "../src/testing/toy-game";
import { testPlayer } from "../src/testing/players";
import { unwrap, unwrapErr } from "./helpers";

const base: Replay = {
  format: 1,
  engine: "toy-taps@1",
  game: "toy-taps",
  day: 20_794,
  player: testPlayer(0),
  tickRate: 60,
  ticks: 600,
  inputs: "AAEAAA",
  score: 3,
  stateHash: "ab".repeat(32),
};

const withField = (field: string, value: unknown): Record<string, unknown> => ({ ...base, [field]: value });
const without = (field: keyof Replay): Record<string, unknown> => {
  const copy: Record<string, unknown> = { ...base };
  delete copy[field];
  return copy;
};

describe("parseReplay accepts honest input", () => {
  test("accepts a valid object and returns a fresh copy", () => {
    const parsed = unwrap(parseReplay({ ...base }));
    expect(parsed).toEqual(base);
    expect(parsed).not.toBe(base);
  });

  test("accepts valid JSON text", () => {
    expect(unwrap(parseReplay(JSON.stringify(base)))).toEqual(base);
  });

  test("serializes with a fixed key order whatever the input order", () => {
    const shuffled = Object.fromEntries(Object.entries(base).reverse());
    const text = serializeReplay(unwrap(parseReplay(shuffled)));
    expect(text).toBe(serializeReplay(base));
    expect(Object.keys(JSON.parse(text))).toEqual([
      "format", "engine", "game", "day", "player", "tickRate", "ticks", "inputs", "score", "stateHash",
    ]);
    expect(unwrap(parseReplay(text))).toEqual(base);
  });

  test("reads every field once, so a getter cannot change its answer", () => {
    let reads = 0;
    const tricky = { ...base };
    Object.defineProperty(tricky, "score", {
      enumerable: true,
      get: () => (reads++ === 0 ? 3 : 99),
    });
    const parsed = unwrap(parseReplay(tricky));
    expect(parsed.score).toBe(3);
    expect(parsed.score).toBe(3);
  });

  test("createReplay builds the canonical record of a run", () => {
    const events = [{ tick: 4, code: 1, x: 10, y: -3 }];
    const replay = createReplay(toyGame, {
      day: 7,
      player: base.player,
      events,
      ticks: 600,
      score: 1,
      stateHash: base.stateHash,
    });
    expect(replay).toEqual({
      format: 1,
      engine: "toy-taps@1",
      game: "toy-taps",
      day: 7,
      player: base.player,
      tickRate: 60,
      ticks: 600,
      inputs: base64UrlEncode(encodeInputs(events)),
      score: 1,
      stateHash: base.stateHash,
    });
    expect(unwrap(parseReplay(replay))).toEqual(replay);
  });
});

describe("parseReplay rejects adversarial input", () => {
  const code = (input: unknown): string => unwrapErr(parseReplay(input)).code;
  const field = (input: unknown): string => unwrapErr(parseReplay(input)).field;

  test("1. text over 64 KiB", () => {
    expect(code(JSON.stringify(base) + " ".repeat(MAX_REPLAY_BYTES))).toBe("too-large");
    expect(code("é".repeat(MAX_REPLAY_BYTES / 2 + 1))).toBe("too-large");
  });

  test("2. object whose canonical form exceeds 64 KiB", () => {
    expect(code(withField("inputs", "A".repeat(MAX_REPLAY_BYTES)))).toBe("too-large");
  });

  test("3. malformed JSON", () => {
    expect(code("{\"format\":1,")).toBe("invalid-json");
    expect(code("")).toBe("invalid-json");
  });

  test("4. values that are not plain objects", () => {
    for (const value of [null, undefined, 42, true, [], "42", "[]", "null", new Map(), new Date(0)]) {
      expect(code(value)).toBe("not-object");
    }
    class Fake {}
    expect(code(Object.assign(new Fake(), base))).toBe("not-object");
  });

  test("5. missing field", () => {
    expect(code(without("stateHash"))).toBe("missing-field");
    expect(field(without("stateHash"))).toBe("stateHash");
    expect(field(without("player"))).toBe("player");
  });

  test("6. extra field, including __proto__ from JSON", () => {
    expect(code(withField("bonus", 1))).toBe("unknown-field");
    expect(field(withField("bonus", 1))).toBe("bonus");
    const proto = JSON.stringify(base).replace("{", "{\"__proto__\":{\"score\":1},");
    expect(code(proto)).toBe("unknown-field");
  });

  test("7. hidden extra keys: symbol and non-enumerable", () => {
    expect(code({ ...base, [Symbol("x")]: 1 })).toBe("unknown-field");
    const hidden = { ...base };
    Object.defineProperty(hidden, "secret", { value: 1, enumerable: false });
    expect(code(hidden)).toBe("unknown-field");
  });

  test("8. unsupported format version", () => {
    expect(code(withField("format", 2))).toBe("unsupported-format");
    expect(code(withField("format", "1"))).toBe("unsupported-format");
  });

  test("9. day of the wrong type or out of range", () => {
    for (const day of ["1", -1, 1.5, 0x100000000, Number.NaN, null]) {
      expect(code(withField("day", day))).toBe("invalid-field");
      expect(field(withField("day", day))).toBe("day");
    }
  });

  test("10. score, ticks and tickRate out of range", () => {
    for (const score of [-1, 0.5, Number.POSITIVE_INFINITY, 0x80000000, "3"]) {
      expect(field(withField("score", score))).toBe("score");
    }
    for (const ticks of [-1, 2.5, 0x80000000]) expect(field(withField("ticks", ticks))).toBe("ticks");
    for (const rate of [0, 1001, 59.5]) expect(field(withField("tickRate", rate))).toBe("tickRate");
  });

  test("11. malformed stateHash", () => {
    for (const hash of ["AB".repeat(32), "ab".repeat(31), "zz".repeat(32), 12]) {
      expect(field(withField("stateHash", hash))).toBe("stateHash");
    }
  });

  test("12. player that is not base58 or has the wrong length", () => {
    for (const player of ["0".repeat(44), "O".repeat(40), "1".repeat(31), "z".repeat(45), 7]) {
      expect(field(withField("player", player))).toBe("player");
    }
  });

  test("13. inputs outside the base64url alphabet", () => {
    for (const inputs of ["AA==", "a+b/", "AA AA", 5]) {
      expect(field(withField("inputs", inputs))).toBe("inputs");
    }
  });

  test("15. text that is not the canonical form, though it parses to a valid run", () => {
    const canonical = serializeReplay(base);
    const variants = [
      canonical.replace("\"score\":3", "\"score\":99,\"score\":3"),
      canonical.replace("\"score\":3", "\"score\":3e0"),
      canonical.replace("\"day\":20794", "\"day\":2.0794e4"),
      JSON.stringify(base, null, 2),
      ` ${canonical}`,
      JSON.stringify(Object.fromEntries(Object.entries(base).reverse())),
      canonical.replace("\"toy-taps\"", "\"toy\\u002dtaps\""),
    ];
    for (const text of variants) {
      expect(code(text)).toBe("non-canonical");
      expect(JSON.parse(text)).toEqual(base);
    }
    expect(unwrap(parseReplay(canonical))).toEqual(base);
  });

  test("16. the canonical check applies to text only, and after the field checks", () => {
    expect(unwrap(parseReplay(Object.fromEntries(Object.entries(base).reverse())))).toEqual(base);
    expect(code(JSON.stringify({ ...base, bonus: 1 }, null, 2))).toBe("unknown-field");
    expect(code(JSON.stringify({ ...base, score: -1 }, null, 2))).toBe("invalid-field");
  });

  test("14. game and engine identifiers with forbidden characters", () => {
    for (const game of ["Toy", "toy taps", "", "-toy", "a".repeat(65), "toy/../x"]) {
      expect(field(withField("game", game))).toBe("game");
    }
    for (const engine of ["", "toy taps@1", "x".repeat(129), "é@1"]) {
      expect(field(withField("engine", engine))).toBe("engine");
    }
  });
});
