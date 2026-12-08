import { describe, expect, test } from "bun:test";
import { decodeInputs, encodeInputs, MAX_TICK, type InputEvent } from "../src/core/inputs";
import { base64UrlDecode, base64UrlEncode } from "../src/core/base64url";
import { rngFromSeed, rngInt, type RngState } from "../src/core/rng";
import { sha256 } from "../src/core/sha256";
import { utf8 } from "../src/core/bytes";
import { unwrap, unwrapErr } from "./helpers";

const ev = (tick: number, code: number, x: number, y: number): InputEvent => ({ tick, code, x, y });

function randomEvents(state: RngState): { events: InputEvent[]; state: RngState } {
  let s = state;
  const draw = (n: number): number => {
    const r = rngInt(s, n);
    s = r.state;
    return r.value;
  };
  const coord = (): number => {
    const pick = draw(8);
    if (pick === 0) return -32768;
    if (pick === 1) return 32767;
    return draw(65536) - 32768;
  };
  const events: InputEvent[] = [];
  let tick = 0;
  const count = draw(21);
  for (let i = 0; i < count; i++) {
    const kind = draw(4);
    tick += kind === 0 ? 0 : kind === 1 ? draw(128) : kind === 2 ? draw(20000) : draw(1 << 20);
    events.push(ev(tick, draw(256), coord(), coord()));
  }
  return { events, state: s };
}

describe("encodeInputs", () => {
  test("encodes an empty list as zero bytes", () => {
    expect(encodeInputs([]).length).toBe(0);
    expect(unwrap(decodeInputs(new Uint8Array([])))).toEqual([]);
  });

  test("writes delta varint, code byte and zigzag coordinates", () => {
    expect([...encodeInputs([ev(0, 1, 0, 0)])]).toEqual([0, 1, 0, 0]);
    expect([...encodeInputs([ev(300, 2, -1, 1), ev(300, 3, 32767, -32768)])]).toEqual([
      0xac, 0x02, 0x02, 0x01, 0x02, 0x00, 0x03, 0xfe, 0xff, 0x03, 0xff, 0xff, 0x03,
    ]);
  });

  test("refuses events it cannot represent", () => {
    const bad: readonly (readonly InputEvent[])[] = [
      [ev(5, 0, 0, 0), ev(4, 0, 0, 0)],
      [ev(-1, 0, 0, 0)],
      [ev(1.5, 0, 0, 0)],
      [ev(MAX_TICK + 1, 0, 0, 0)],
      [ev(0, 256, 0, 0)],
      [ev(0, -1, 0, 0)],
      [ev(0, 1.5, 0, 0)],
      [ev(0, 0, 32768, 0)],
      [ev(0, 0, 0, -32769)],
      [ev(0, 0, 0.5, 0)],
    ];
    for (const events of bad) expect(() => encodeInputs(events)).toThrow(RangeError);
  });
});

describe("decodeInputs", () => {
  test("round-trips 10 000 random sequences, also through base64url", () => {
    let state = rngFromSeed(sha256(utf8("baton/test/codec")));
    for (let i = 0; i < 10000; i++) {
      const sample = randomEvents(state);
      state = sample.state;
      const bytes = encodeInputs(sample.events);
      expect(unwrap(decodeInputs(bytes))).toEqual(sample.events);
      expect(unwrap(base64UrlDecode(base64UrlEncode(bytes)))).toEqual(bytes);
    }
  });

  test("accepts the largest tick and coordinates", () => {
    const events = [ev(MAX_TICK, 255, -32768, 32767)];
    expect(unwrap(decodeInputs(encodeInputs(events)))).toEqual(events);
  });

  test("rejects truncated streams", () => {
    for (const bytes of [[0x80], [0x00], [0x00, 0x01], [0x00, 0x01, 0x00], [0x00, 0x01, 0x80]]) {
      expect(unwrapErr(decodeInputs(new Uint8Array(bytes)))).toBe("truncated");
    }
  });

  test("rejects oversized and non-minimal varints", () => {
    expect(unwrapErr(decodeInputs(new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x08, 0, 0, 0])))).toBe(
      "varint-overflow",
    );
    expect(unwrapErr(decodeInputs(new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x80, 0x01])))).toBe(
      "varint-overflow",
    );
    expect(unwrapErr(decodeInputs(new Uint8Array([0x80, 0x00, 0x01, 0x00, 0x00])))).toBe(
      "non-canonical",
    );
    expect(unwrapErr(decodeInputs(new Uint8Array([0x00, 0x01, 0x81, 0x00, 0x00])))).toBe(
      "non-canonical",
    );
  });

  test("rejects coordinates outside 16-bit range", () => {
    expect(unwrapErr(decodeInputs(new Uint8Array([0x00, 0x01, 0x80, 0x80, 0x04, 0x00])))).toBe(
      "coord-range",
    );
    expect(unwrapErr(decodeInputs(new Uint8Array([0x00, 0x01, 0x00, 0x80, 0x80, 0x04])))).toBe(
      "coord-range",
    );
  });

  test("rejects a cumulative tick above MAX_TICK", () => {
    const head = [...encodeInputs([ev(MAX_TICK, 0, 0, 0)])];
    expect(unwrapErr(decodeInputs(new Uint8Array([...head, 0x01, 0x00, 0x00, 0x00])))).toBe(
      "tick-overflow",
    );
  });
});
