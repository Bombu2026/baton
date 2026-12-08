import { describe, expect, test } from "bun:test";
import { createJuice } from "../src/host/juice/juice";
import { sharedAudioBus } from "../src/host/juice/audio";
import { sharedHaptics } from "../src/host/juice/haptics";
import type { Feedback, FeedbackDetector } from "../src/host/juice/feedback";
import type { HapticName } from "../src/host/juice/haptics";
import type { SoundName } from "../src/host/juice/sounds";
import type { RenderFrame } from "../src/host/types";
import type { InputEvent } from "../src/core/inputs";
import { fakeContext, seededRandom } from "./juice-fakes";

interface Counter {
  readonly n: number;
}

const perfect: FeedbackDetector<Counter> = (a, b) =>
  b.n > a.n ? [{ type: "score", tier: "perfect", value: 15, x: 180, y: 300 }] : [];

function frame(state: Counter, over: Partial<RenderFrame<Counter>> = {}): RenderFrame<Counter> {
  return {
    state,
    previous: state,
    before: state,
    steps: [],
    inputs: [],
    tick: state.n,
    alpha: 0,
    timeMs: 16,
    dtMs: 16,
    finished: false,
    finishedForMs: 0,
    ...over,
  };
}

function setup(options: { reducedMotion?: boolean; detect?: FeedbackDetector<Counter> } = {}) {
  const sounds: SoundName[] = [];
  const buzzes: HapticName[] = [];
  const juice = createJuice<Counter>({
    detect: options.detect ?? perfect,
    reducedMotion: options.reducedMotion ?? false,
    random: seededRandom(42),
    sound: { play: (name) => (sounds.push(name), true) },
    haptics: { play: (name) => (buzzes.push(name), true) },
  });
  return { juice, sounds, buzzes };
}

function advanceFor(juice: { advance(dt: number): void }, ms: number): void {
  for (let t = 0; t < ms; t += 16) juice.advance(16);
}

describe("juice orchestrator", () => {
  test("routes a detected score to particles, texts, camera, sound and haptics", () => {
    const { juice, sounds, buzzes } = setup();
    const found = juice.update(frame({ n: 1 }, { before: { n: 0 }, steps: [{ n: 1 }] }));
    expect(found.length).toBe(1);
    expect(sounds).toEqual(["perfect"]);
    expect(buzzes).toEqual(["perfect"]);
    expect(juice.particles.alive).toBeGreaterThan(10);
    expect(juice.texts.alive).toBe(2);
    expect(juice.camera.zoom).toBeGreaterThan(1);
    expect(juice.flash.alpha).toBeGreaterThan(0);
  });

  test("reads every tick of a long frame", () => {
    const { juice, sounds } = setup();
    const found = juice.update(frame({ n: 3 }, { before: { n: 0 }, steps: [{ n: 1 }, { n: 2 }, { n: 3 }] }));
    expect(found.length).toBe(3);
    expect(sounds.length).toBe(3);
  });

  test("answers each accepted input with a tap, unless disabled", () => {
    const { juice, sounds } = setup();
    const input: InputEvent = { tick: 0, code: 1, x: 10, y: 20 };
    juice.update(frame({ n: 0 }, { inputs: [input] }));
    expect(sounds).toEqual(["tap"]);
    expect(juice.rings.alive).toBe(1);
    const quiet: SoundName[] = [];
    const silent = createJuice<Counter>({ onInput: null, sound: { play: (n) => (quiet.push(n), true) }, haptics: null });
    silent.update(frame({ n: 0 }, { inputs: [input] }));
    expect(quiet).toEqual([]);
  });

  test("draws the scene under the camera and the HUD above it", () => {
    const { juice } = setup();
    juice.trigger({ type: "hit", strength: 1, x: 100, y: 100 });
    juice.advance(16);
    const fake = fakeContext();
    juice.render(
      fake.ctx,
      () => fake.ctx.fillText("scene", 0, 0),
      () => fake.ctx.fillText("hud", 0, 0),
    );
    const names = fake.names();
    const sceneAt = fake.calls.findIndex((c) => c.name === "fillText" && c.args[0] === "scene");
    const hudAt = fake.calls.findIndex((c) => c.name === "fillText" && c.args[0] === "hud");
    expect(names.indexOf("translate")).toBeLessThan(sceneAt);
    expect(names.slice(sceneAt, hudAt)).toContain("restore");
    expect(fake.depth()).toBe(0);
  });

  test("reduced motion softens the shake and the flash", () => {
    const { juice } = setup({ reducedMotion: true });
    expect(juice.reducedMotion).toBe(true);
    for (let i = 0; i < 30; i++) {
      juice.trigger({ type: "hit", strength: 1, x: 100, y: 100 });
      juice.advance(16);
      expect(Math.abs(juice.camera.offsetX)).toBeLessThanOrEqual(14 * 0.25);
      expect(juice.flash.alpha).toBeLessThanOrEqual(0.2);
    }
  });

  test("the countdown cues 3, 2, 1 and GO once each and draws them", () => {
    const { juice, sounds } = setup();
    juice.countdown();
    advanceFor(juice, 1000);
    const fake = fakeContext();
    juice.render(fake.ctx, () => {});
    expect(fake.texts()).toContain("2");
    advanceFor(juice, 2400);
    expect(sounds).toEqual(["countdown", "countdown", "countdown", "go"]);
  });

  test("the end screen counts the score up with ticks and lands on it", () => {
    const { juice, sounds } = setup();
    juice.endScreen({ title: "TIME UP", score: 50 });
    advanceFor(juice, 400);
    const mid = fakeContext();
    juice.render(mid.ctx, () => {});
    expect(mid.texts()).toContain("TIME UP");
    advanceFor(juice, 3000);
    const end = fakeContext();
    juice.render(end.ctx, () => {});
    expect(end.texts()).toContain("50");
    expect(sounds.filter((s) => s === "tick").length).toBeGreaterThan(3);
  });

  test("a banner, a transition and speed lines show up in the overlay", () => {
    const { juice } = setup();
    juice.banner("HELLO");
    juice.transition("out", 400);
    advanceFor(juice, 200);
    juice.speed(1);
    const fake = fakeContext();
    juice.render(fake.ctx, () => {});
    expect(fake.texts()).toContain("HELLO");
    expect(fake.names()).toContain("arc");
    expect(fake.count("lineTo")).toBeGreaterThan(10);
    advanceFor(juice, 2000);
    const later = fakeContext();
    juice.render(later.ctx, () => {});
    expect(later.count("lineTo")).toBe(0);
    expect(later.count("fillRect")).toBe(1);
  });

  test("customize can rewrite a plan", () => {
    const sounds: SoundName[] = [];
    const juice = createJuice<Counter>({
      detect: perfect,
      sound: { play: (n) => (sounds.push(n), true) },
      haptics: null,
      customize: (_fb: Feedback, plan) => ({ ...plan, sound: { name: "victory", pitch: 1, step: 0 } }),
    });
    juice.update(frame({ n: 1 }, { before: { n: 0 }, steps: [{ n: 1 }] }));
    expect(sounds).toEqual(["victory"]);
  });

  test("keeps its own display clock, driven only by frame time", () => {
    const { juice } = setup();
    juice.update(frame({ n: 0 }, { dtMs: 16 }));
    juice.update(frame({ n: 0 }, { dtMs: 9999 }));
    juice.advance(Number.NaN);
    expect(juice.timeMs).toBe(16 + 250);
    expect(juice.tweens.nowMs).toBe(juice.timeMs);
  });

  test("falls back to the page-wide sound and haptics, silent outside a browser", () => {
    const juice = createJuice<Counter>({ detect: perfect, random: seededRandom(3) });
    expect(() => juice.update(frame({ n: 1 }, { before: { n: 0 }, steps: [{ n: 1 }] }))).not.toThrow();
    expect(sharedAudioBus()).toBe(sharedAudioBus());
    expect(sharedAudioBus().status).toBe("unavailable");
    expect(sharedHaptics().supported).toBe(false);
    expect(sharedHaptics()).toBe(sharedHaptics());
  });

  test("works without sound or haptics and reset clears everything", () => {
    const juice = createJuice<Counter>({ detect: perfect, sound: null, haptics: null, random: seededRandom(1) });
    juice.update(frame({ n: 1 }, { before: { n: 0 }, steps: [{ n: 1 }] }));
    juice.banner("X");
    expect(juice.particles.alive).toBeGreaterThan(0);
    juice.reset();
    expect([juice.particles.alive, juice.rings.alive, juice.texts.alive, juice.camera.trauma, juice.flash.alpha]).toEqual([0, 0, 0, 0, 0]);
    const fake = fakeContext();
    juice.render(fake.ctx, () => {});
    expect(fake.texts()).toEqual([]);
  });
});
