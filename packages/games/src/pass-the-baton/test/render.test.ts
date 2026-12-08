import { describe, expect, test } from "bun:test";
import { SLEEVE } from "@baton/art";
import { fakeContext } from "./fake-canvas";
import { createRenderer } from "../render";
import { idealTick, passTheBatonGame as game, type PassState } from "../rules";
import { advanceTo, deepFreeze, seedOf, tapAt } from "./helpers";

function scenes(): Record<string, PassState> {
  const start = game.init(seedOf(21));
  const midLeg = advanceTo(start, start.legStart + 40);
  const inZone = advanceTo(start, idealTick(start) - 1);
  const perfect = tapAt(start, idealTick(start));
  const dropped = tapAt(start, start.legStart + 2);
  const overrun = advanceTo(start, idealTick(start) + start.halfWidths[0]! + 3);
  let finished = perfect;
  while (!game.isOver(finished)) finished = tapAt(finished, idealTick(finished));
  let timedOut = start;
  while (!game.isOver(timedOut)) timedOut = game.step(timedOut, []);
  const late = tapAt(start, idealTick(start) + 4);
  const early = tapAt(start, idealTick(start) - 4);
  const good = tapAt(start, idealTick(start) + 2);
  return { start, midLeg, inZone, perfect, dropped, overrun, finished, timedOut, late, early, good };
}

const all = scenes();

describe("renderer safety", () => {

  test("draws every scene without throwing and without touching the state", () => {
    const renderer = createRenderer();
    for (const [name, state] of Object.entries(all)) {
      const frozen = deepFreeze(state);
      const before = game.serialize(frozen);
      const fake = fakeContext();
      expect(() => renderer.draw(fake.ctx, frozen, frozen.tick)).not.toThrow();
      expect(game.serialize(frozen)).toEqual(before);
      expect(fake.calls.length).toBeGreaterThan(50);
      expect({ name, ok: fake.texts().length > 0 }).toEqual({ name, ok: true });
    }
  });

  test("balances save and restore", () => {
    const renderer = createRenderer();
    for (const state of Object.values(all)) {
      const fake = fakeContext();
      renderer.draw(fake.ctx, state, state.tick);
      const saves = fake.calls.filter((c) => c.name === "save").length;
      const restores = fake.calls.filter((c) => c.name === "restore").length;
      expect(saves).toBe(restores);
    }
  });
});

describe("renderer content", () => {
  test("shows the score, the time left and the handoff number", () => {
    const fake = fakeContext();
    createRenderer().draw(fake.ctx, all.perfect!, all.perfect!.tick);
    const texts = fake.texts();
    expect(texts).toContain("100");
    expect(texts.some((t) => /^\d+\.\d$/.test(t))).toBe(true);
    expect(texts).toContain("2/24");
  });

  test("gives clear feedback for each outcome", () => {
    const expectations: readonly (readonly [string, string])[] = [
      ["perfect", "PERFECT"],
      ["good", "GOOD"],
      ["late", "LATE"],
      ["early", "EARLY"],
      ["dropped", "DROPPED"],
      ["overrun", "DROPPED"],
    ];
    for (const [scene, label] of expectations) {
      const state = all[scene]!;
      const fake = fakeContext();
      createRenderer().draw(fake.ctx, state, state.tick);
      expect({ scene, has: fake.texts().includes(label) }).toEqual({ scene, has: true });
    }
  });
});

describe("renderer feedback", () => {
  test("shows the points won and the time penalty", () => {
    const perfect = fakeContext();
    createRenderer().draw(perfect.ctx, all.perfect!, all.perfect!.tick);
    expect(perfect.texts()).toContain("+100");
    const dropped = fakeContext();
    createRenderer().draw(dropped.ctx, all.dropped!, all.dropped!.tick);
    expect(dropped.texts()).toContain("-1 s");
  });

  test("shows the streak once it is going", () => {
    let state = all.perfect!;
    state = tapAt(state, idealTick(state));
    const fake = fakeContext();
    createRenderer().draw(fake.ctx, state, state.tick);
    expect(fake.texts()).toContain("STREAK");
    expect(fake.texts()).toContain("x2");
  });

  test("invites the first tap on the live game, then announces the end of the shift", () => {
    const ready = fakeContext();
    createRenderer().draw(ready.ctx, all.start!, 0);
    expect(ready.texts()).toContain("TAP");
    expect(ready.texts()).toContain("when the baton hits the line");
    const done = fakeContext();
    createRenderer().draw(done.ctx, all.finished!, all.finished!.tick);
    expect(done.texts()).toContain("SHIFT COMPLETE");
    expect(done.texts()).toContain("2400");
    const out = fakeContext();
    createRenderer().draw(out.ctx, all.timedOut!, all.timedOut!.tick);
    expect(out.texts()).toContain("TIME'S UP");
  });

  test("paints the baton's mint sleeve in every scene", () => {
    const renderer = createRenderer();
    for (const [name, state] of Object.entries(all)) {
      const fake = fakeContext();
      renderer.draw(fake.ctx, state, state.tick);
      expect({ name, baton: fake.fills().includes(SLEEVE.base.toLowerCase()) }).toEqual({ name, baton: true });
    }
  });
});
