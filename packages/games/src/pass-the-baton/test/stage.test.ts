import { describe, expect, test } from "bun:test";
import { noisyBot } from "../bot";
import { heldPoint, handWorld } from "../render-rig";
import { stageAt } from "../render-stage";
import { cameraAt, legsOf, momentOf } from "../render-world";
import { idealTick, passTheBatonGame as game, type PassState } from "../rules";
import { PASSES } from "../rules-content";
import { advanceTo, seedOf, tapAt } from "./helpers";

/** Every state of a run, tick by tick, from a list of taps. */
function statesOf(seed: Uint8Array, taps: (s: PassState) => boolean): PassState[] {
  let state = game.init(seed);
  const out = [state];
  while (!game.isOver(state)) {
    state = game.step(state, taps(state) ? [{ tick: state.tick, code: 1, x: 180, y: 320 }] : []);
    out.push(state);
  }
  return out;
}

const noisyStates = (index: number): PassState[] => {
  const run = noisyBot(seedOf(index), { spread: 14 });
  const ticks = new Set(run.events.map((e) => e.tick));
  return statesOf(seedOf(index), (s) => ticks.has(s.tick));
};

describe("relay world", () => {
  test("lays the legs end to end along the track", () => {
    const state = game.init(seedOf(3));
    const legs = legsOf(state);
    expect(legs.length).toBe(PASSES);
    for (let i = 1; i < legs.length; i++) expect(legs[i]!.start).toBeGreaterThan(legs[i - 1]!.line);
  });

  test("brings the baton tip onto the white line on the ideal tick", () => {
    for (const index of [1, 2, 3, 4]) {
      const start = game.init(seedOf(index));
      const state = advanceTo(start, idealTick(start));
      const stage = stageAt(state, state.tick);
      const runner = stage.actors.find((a) => a.holds);
      expect(runner).toBeDefined();
      const tip = heldPoint(runner!.figure, "tip");
      expect(Math.abs(tip[0] - legsOf(state)[0]!.line)).toBeLessThan(2);
    }
  });

  test("puts the receiver's open hand on the line as the baton arrives", () => {
    const start = game.init(seedOf(5));
    const state = advanceTo(start, idealTick(start));
    const stage = stageAt(state, state.tick);
    const receiver = stage.actors.find((a) => !a.holds && a.figure.pose.near.hand === "open");
    expect(receiver).toBeDefined();
    expect(Math.abs(handWorld(receiver!.figure)[0] - legsOf(state)[0]!.line)).toBeLessThan(3);
  });
});

describe("the baton is never lost", () => {
  test("exactly one baton is on stage at every tick of clean, sloppy and dropped runs", () => {
    const runs = [noisyStates(1), noisyStates(2), statesOf(seedOf(7), (s) => s.tick === s.legStart + 2)];
    for (const states of runs) {
      for (const state of states) {
        for (const alpha of [0, 0.5]) {
          const stage = stageAt(state, state.tick + alpha);
          const batons = stage.actors.filter((a) => a.holds).length + (stage.loose ? 1 : 0);
          expect({ tick: state.tick, batons }).toEqual({ tick: state.tick, batons: 1 });
        }
      }
    }
  });

  test("a dropped baton falls, lies on the track, then the receiver picks it up", () => {
    const start = game.init(seedOf(8));
    const dropped = tapAt(start, start.legStart + 2);
    const kinds = new Set<string>();
    let state = dropped;
    while (state.tick < state.legStart) {
      const stage = stageAt(state, state.tick);
      kinds.add(stage.loose?.kind ?? "held");
      state = game.step(state, []);
    }
    expect([...kinds]).toEqual(["air", "lying", "held"]);
  });
});

describe("camera", () => {
  test("pans fast but never jumps between two display frames", () => {
    for (const states of [noisyStates(3), statesOf(seedOf(9), (s) => s.tick === s.legStart + 2)]) {
      let last = cameraAt(states[0]!, momentOf(states[0]!, 0));
      for (const state of states.slice(1)) {
        for (const alpha of [0, 0.5]) {
          const now = cameraAt(state, momentOf(state, state.tick + alpha));
          expect(Math.abs(now - last)).toBeLessThan(90);
          last = now;
        }
      }
    }
  });
});
