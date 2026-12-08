import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkEvents, EMPTY_GATE, encodeInputs, gateInput, type InputEvent } from "@baton/engine";
import { findForbidden, stripCommentsAndStrings } from "../../../engine/src/testing/forbidden";
import { helicopterMoneyGame as game, TAP } from "./rules";
import { tapAt } from "./test-support";

const MAX_INPUT_BYTES = 3800;
const RULE_FILES = ["rules.ts", "rules-world.ts"];

function tapsEvery(gap: number, from: number, until: number): InputEvent[] {
  const events: InputEvent[] = [];
  for (let tick = from; tick < until && events.length < game.maxEvents; tick += gap) events.push(tapAt(tick));
  return events;
}

describe("human limits", () => {
  test("ten taps per second at most", () => {
    expect(game.minEventGapTicks).toBe(6);
    expect(checkEvents(game, [tapAt(10), tapAt(15)], game.maxTicks)).toBe("event-gap");
    expect(checkEvents(game, [tapAt(10), tapAt(16)], game.maxTicks)).toBeNull();
  });

  test("tapping at the top rate for the whole game is accepted", () => {
    expect(game.maxEvents * game.minEventGapTicks).toBeGreaterThanOrEqual(game.maxTicks);
    const events = tapsEvery(game.minEventGapTicks, 0, game.maxTicks);
    expect(events.length).toBe(game.maxEvents);
    expect(checkEvents(game, events, game.maxTicks)).toBeNull();
  });

  test("the input gate keeps every tap a human can make", () => {
    let gate = EMPTY_GATE;
    for (let tick = 0; tick < game.maxTicks; tick += game.minEventGapTicks) gate = gateInput(gate, game, tick, TAP, 0, 0);
    expect(gate.events.length).toBe(game.maxEvents);
  });
});

describe("input size", () => {
  test("the densest possible game encodes under 3 800 bytes", () => {
    const bytes = encodeInputs(tapsEvery(game.minEventGapTicks, 0, game.maxTicks));
    expect(bytes.length).toBe(4 * game.maxEvents);
    expect(bytes.length).toBeLessThan(MAX_INPUT_BYTES);
  });

  test("long pauses cost at most one byte each and never beat the densest game", () => {
    const sparse = [...tapsEvery(200, 150, game.maxTicks)];
    const mixed = [...tapsEvery(130, 0, 3000), ...tapsEvery(game.minEventGapTicks, 3002, game.maxTicks)];
    for (const events of [sparse, mixed]) {
      expect(checkEvents(game, events, game.maxTicks)).toBeNull();
      expect(encodeInputs(events).length).toBeLessThan(4 * game.maxEvents);
    }
  });
});

describe("deterministic sources", () => {
  const sources = RULE_FILES.map((file) => ({ file, text: readFileSync(join(import.meta.dir, file), "utf8") }));

  test("no forbidden token in the rules files", () => {
    const findings = sources.flatMap(({ file, text }) => findForbidden(text).map((f) => `${file}:${f.line} ${f.token}`));
    expect(findings).toEqual([]);
  });

  test("no float literal and no division in the rules files", () => {
    for (const { text } of sources) {
      const code = stripCommentsAndStrings(text).replace(/import[^;]*;/g, "");
      expect(code).not.toMatch(/\d\.\d/);
      expect(code).not.toMatch(/[^/*]\/[^/*]/);
    }
  });
});
