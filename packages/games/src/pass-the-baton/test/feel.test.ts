import { describe, expect, test } from "bun:test";
import type { HapticName, InputEvent, PlayOptions, RenderFrame, SoundName } from "@baton/engine";
import { fakeContext } from "./fake-canvas";
import { createPassRenderer, OUTRO_MS } from "../render";
import { idealTick, legActive, passTheBatonGame as game, type PassState } from "../rules";
import { TAP } from "../rules-scoring";
import { seedOf } from "./helpers";

interface Heard {
  readonly tick: number;
  readonly name: SoundName;
  readonly pitch: number;
}

const FRAME_MS = 1000 / 60;

/** Plays a run frame by frame through the renderer and records every sound and buzz. */
function play(seed: Uint8Array, tapAt: (s: PassState) => number | null, outroMs = 0): { sounds: Heard[]; buzzes: HapticName[] } {
  const sounds: Heard[] = [];
  const buzzes: HapticName[] = [];
  let tick = 0;
  const renderer = createPassRenderer({
    sound: { play: (name: SoundName, o?: PlayOptions) => (sounds.push({ tick, name, pitch: o?.pitch ?? 1 }), true) },
    haptics: { play: (name: HapticName) => (buzzes.push(name), true) },
    random: () => 0.5,
    reducedMotion: false,
  });
  const fake = fakeContext();
  const frame = (before: PassState, state: PassState, inputs: readonly InputEvent[], finishedForMs: number): RenderFrame<PassState> => ({
    state,
    previous: before,
    before,
    steps: before === state ? [] : [state],
    inputs,
    tick: state.tick,
    alpha: 0,
    timeMs: state.tick * FRAME_MS + finishedForMs,
    dtMs: FRAME_MS,
    finished: game.isOver(state),
    finishedForMs,
  });
  let state = game.init(seed);
  while (!game.isOver(state)) {
    const at = legActive(state) ? tapAt(state) : null;
    const taps: InputEvent[] = at === state.tick ? [{ tick: state.tick, code: TAP, x: 180, y: 400 }] : [];
    const next = game.step(state, taps);
    tick = next.tick;
    renderer.drawFrame?.(fake.ctx, frame(state, next, taps, 0));
    state = next;
  }
  for (let ms = FRAME_MS; ms <= outroMs; ms += FRAME_MS) renderer.drawFrame?.(fake.ctx, frame(state, state, [], ms));
  return { sounds, buzzes };
}

const names = (heard: readonly Heard[]): SoundName[] => heard.map((h) => h.name);

describe("feel channels", () => {
  test("a perfect handoff slaps, chimes and buzzes on the tap's frame", () => {
    const start = game.init(seedOf(31));
    const ideal = idealTick(start);
    const { sounds, buzzes } = play(seedOf(31), (s) => (s.pass === 0 ? idealTick(s) : null));
    const onTap = sounds.filter((s) => s.tick === ideal + 1);
    expect(names(onTap)).toContain("hit");
    expect(names(onTap)).toContain("perfect");
    expect(buzzes).toContain("perfect");
  });

  test("the approach is heard: footsteps rising in pitch, then a cue as the baton enters the zone", () => {
    const { sounds } = play(seedOf(32), (s) => (s.pass === 0 ? idealTick(s) : null));
    const steps = sounds.filter((s) => s.name === "tick" && s.tick < 160);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps[steps.length - 1]!.pitch).toBeGreaterThan(steps[0]!.pitch);
    expect(names(sounds)).toContain("countdown");
  });

  test("a dropped baton is heard twice: the fumble, then the clonk on the track", () => {
    const { sounds, buzzes } = play(seedOf(33), (s) => (s.pass === 0 ? s.legStart + 3 : null));
    const miss = sounds.find((s) => s.name === "miss");
    expect(miss).toBeDefined();
    const clonk = sounds.find((s) => s.name === "hit" && s.tick > miss!.tick);
    expect(clonk).toBeDefined();
    expect(clonk!.pitch).toBeLessThan(1);
    expect(buzzes).toContain("miss");
    expect(buzzes).toContain("hit");
  });

  test("a streak climbs: the combo note steps up with every clean handoff", () => {
    const { sounds } = play(seedOf(34), (s) => (s.pass < 6 ? idealTick(s) : null));
    expect(sounds.filter((s) => s.name === "combo").length).toBeGreaterThanOrEqual(4);
  });

  test("the shift ends with a fanfare and the score counts up on the card", () => {
    const { sounds } = play(seedOf(35), (s) => idealTick(s), OUTRO_MS);
    expect(names(sounds)).toContain("victory");
    const after = sounds.filter((s) => s.name === "tick" && s.pitch >= 1);
    expect(after.length).toBeGreaterThan(5);
  });
});
