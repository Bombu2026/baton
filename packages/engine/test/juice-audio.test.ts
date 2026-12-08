import { describe, expect, test } from "bun:test";
import { claimVoice, createAudioBus } from "../src/host/juice/audio";
import { SOUND_NAMES, soundRecipe } from "../src/host/juice/sounds";
import { DEFAULT_FEEL_PREFS, FEEL_PREFS_KEY, loadFeelPrefs, parseFeelPrefs, saveFeelPrefs, updateFeelPrefs } from "../src/host/juice/prefs";
import { createHaptics, HAPTIC_NAMES, HAPTIC_PATTERNS } from "../src/host/juice/haptics";
import { prefersReducedMotion } from "../src/host/juice/motion-pref";
import { FakeAudioContext, FakeTarget, MemoryStorage, throwingStorage } from "./juice-fakes";

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function runningBus(storage = new MemoryStorage()) {
  const fake = new FakeAudioContext();
  let created = 0;
  const bus = createAudioBus({
    createContext: () => {
      created++;
      return fake.asAudioContext();
    },
    storage,
  });
  return { bus, fake, storage, created: () => created };
}

describe("feel preferences", () => {
  test("parses stored preferences and falls back on anything odd", () => {
    expect(FEEL_PREFS_KEY).toBe("baton:feel");
    expect(parseFeelPrefs(null)).toEqual(DEFAULT_FEEL_PREFS);
    expect(parseFeelPrefs("not json")).toEqual(DEFAULT_FEEL_PREFS);
    expect(parseFeelPrefs("[1,2]")).toEqual(DEFAULT_FEEL_PREFS);
    expect(parseFeelPrefs('{"muted":true,"volume":0.3,"haptics":false}')).toEqual({ muted: true, volume: 0.3, haptics: false });
    expect(parseFeelPrefs('{"volume":7}').volume).toBe(1);
    expect(parseFeelPrefs('{"volume":-1}').volume).toBe(0);
    expect(parseFeelPrefs('{"volume":"loud","muted":"yes"}')).toEqual(DEFAULT_FEEL_PREFS);
  });

  test("survives a storage that throws", () => {
    expect(loadFeelPrefs(throwingStorage)).toEqual(DEFAULT_FEEL_PREFS);
    expect(saveFeelPrefs(throwingStorage, DEFAULT_FEEL_PREFS)).toBe(false);
    expect(loadFeelPrefs(null)).toEqual(DEFAULT_FEEL_PREFS);
    expect(updateFeelPrefs(null, { muted: true })).toEqual({ ...DEFAULT_FEEL_PREFS, muted: true });
  });

  test("updates merge with what is stored", () => {
    const storage = new MemoryStorage();
    updateFeelPrefs(storage, { haptics: false });
    updateFeelPrefs(storage, { muted: true });
    expect(loadFeelPrefs(storage)).toEqual({ ...DEFAULT_FEEL_PREFS, haptics: false, muted: true });
  });
});

describe("audio bus", () => {
  test("stays silent and never throws without Web Audio", () => {
    const storage = new MemoryStorage();
    const bus = createAudioBus({ createContext: null, storage });
    bus.unlock();
    expect(bus.status).toBe("unavailable");
    expect(bus.play("tap")).toBe(false);
    bus.setMuted(true);
    expect(bus.muted).toBe(true);
    expect(loadFeelPrefs(storage).muted).toBe(true);
  });

  test("creates no context before the first gesture", () => {
    const { bus, created } = runningBus();
    expect(bus.status).toBe("locked");
    expect(bus.play("tap")).toBe(false);
    expect(created()).toBe(0);
  });

  test("unlock creates one context, resumes it and wires a limited master bus", async () => {
    const { bus, fake, created } = runningBus();
    bus.unlock();
    bus.unlock();
    expect(created()).toBe(1);
    expect(fake.resumeCalls).toBeGreaterThanOrEqual(1);
    expect(fake.compressors.length).toBe(1);
    const master = fake.gains[0]!;
    expect(master.connections).toContain(fake.compressors[0]);
    expect(fake.compressors[0]!.connections).toContain(fake.destination);
    await flush();
    expect(bus.status).toBe("running");
  });

  test("plays a synthesized sound with click-free envelopes once running", async () => {
    const { bus, fake } = runningBus();
    bus.unlock();
    await flush();
    fake.currentTime = 1;
    const before = fake.gains.length;
    expect(bus.play("perfect")).toBe(true);
    expect(fake.oscillators.length).toBeGreaterThan(0);
    for (const osc of fake.oscillators) {
      expect(osc.started[0]).toBeGreaterThanOrEqual(1);
      expect(osc.stopped[0]).toBeGreaterThan(osc.started[0]!);
    }
    for (const gain of fake.gains.slice(before)) {
      const first = gain.gain.events[0]!;
      expect(first[0]).toBe("set");
      expect(first[1]).toBeLessThanOrEqual(0.001);
      expect(gain.gain.events.some((e) => e[0] === "exp")).toBe(true);
    }
  });

  test("drops sounds while suspended and asks to resume", async () => {
    const { bus, fake } = runningBus();
    fake.resumeTo = "suspended";
    bus.unlock();
    await flush();
    const calls = fake.resumeCalls;
    expect(bus.status).toBe("suspended");
    expect(bus.play("good")).toBe(false);
    expect(fake.resumeCalls).toBe(calls + 1);
    expect(fake.oscillators.length).toBe(0);
    fake.state = "closed";
    expect(bus.play("good")).toBe(false);
    expect(bus.status).toBe("unavailable");
  });

  test("throttles a repeated sound but not different ones", async () => {
    const { bus, fake } = runningBus();
    bus.unlock();
    await flush();
    expect(bus.play("tap")).toBe(true);
    expect(bus.play("tap")).toBe(false);
    expect(bus.play("good")).toBe(true);
    fake.currentTime += 0.05;
    expect(bus.play("tap")).toBe(true);
  });

  test("mute ramps the master gain down and is remembered", async () => {
    const { bus, fake, storage } = runningBus();
    bus.unlock();
    await flush();
    bus.setMuted(true);
    const master = fake.gains[0]!;
    expect(master.gain.events.some(([kind, value]) => kind === "target" && value === 0)).toBe(true);
    expect(bus.play("tap")).toBe(false);
    expect(bus.toggleMute()).toBe(false);
    expect(bus.toggleMute()).toBe(true);
    const again = runningBus(storage);
    expect(again.bus.muted).toBe(true);
    again.bus.unlock();
    expect(again.fake.gains[0]!.gain.value).toBe(0);
  });

  test("volume is clamped and remembered", () => {
    const { bus, storage } = runningBus();
    bus.setVolume(2);
    expect(bus.volume).toBe(1);
    bus.setVolume(-1);
    expect(bus.volume).toBe(0);
    bus.setVolume(Number.NaN);
    expect(bus.volume).toBe(0);
    bus.setVolume(0.4);
    expect(loadFeelPrefs(storage).volume).toBe(0.4);
  });

  test("a failing context factory leaves the bus unavailable", () => {
    const bus = createAudioBus({
      createContext: () => {
        throw new Error("no audio device");
      },
      storage: null,
    });
    bus.unlock();
    expect(bus.status).toBe("unavailable");
    expect(bus.play("tap")).toBe(false);
  });

  test("unlocks on the first gesture and removes its listeners", () => {
    const { bus, created } = runningBus();
    const target = new FakeTarget();
    const detach = bus.unlockOn(target.asEventTarget());
    expect(target.total()).toBe(3);
    target.dispatch("pointerdown");
    expect(created()).toBe(1);
    expect(target.total()).toBe(0);
    detach();
    const other = new FakeTarget();
    const early = bus.unlockOn(other.asEventTarget());
    early();
    expect(other.total()).toBe(0);
  });

  test("keeps listening after a touch down, which grants no activation yet, until the touch ends", () => {
    const { bus, created } = runningBus();
    const target = new FakeTarget();
    bus.unlockOn(target.asEventTarget());
    target.dispatch("pointerdown", { pointerType: "touch" });
    expect(created()).toBe(1);
    expect(target.total()).toBe(3);
    target.dispatch("touchend");
    expect(target.total()).toBe(0);
  });

  test("claims a voice slot only when one is free", () => {
    const slots = new Float64Array(2);
    expect(claimVoice(slots, 0, 1)).toBe(true);
    expect(claimVoice(slots, 0, 1)).toBe(true);
    expect(claimVoice(slots, 0.5, 1)).toBe(false);
    expect(claimVoice(slots, 1, 2)).toBe(true);
  });
});

describe("sound bank", () => {
  test("every sound is short, audible and starts on time", () => {
    expect(SOUND_NAMES.length).toBeGreaterThanOrEqual(12);
    for (const name of SOUND_NAMES) {
      const voices = soundRecipe(name);
      expect(voices.length).toBeGreaterThan(0);
      for (const v of voices) {
        expect(v.start).toBeGreaterThanOrEqual(0);
        expect(v.duration).toBeGreaterThan(0);
        expect(v.gain).toBeGreaterThan(0);
        expect(v.gain).toBeLessThanOrEqual(1);
        expect(v.start + v.duration).toBeLessThan(1.6);
      }
    }
  });

  test("a combo climbs in pitch, a pitch factor transposes", () => {
    const freq = (step: number, pitch = 1): number => {
      const first = soundRecipe("combo", pitch, step)[0]!;
      return first.kind === "tone" ? first.freq : Number.NaN;
    };
    expect(freq(1)).toBeLessThan(freq(2));
    expect(freq(2)).toBeLessThan(freq(5));
    expect(freq(5)).toBeLessThan(freq(9));
    expect(freq(1, 2)).toBeCloseTo(2 * freq(1), 6);
    expect(Number.isFinite(freq(500))).toBe(true);
    expect(freq(500)).toBe(freq(1000));
  });
});

describe("haptics", () => {
  test("does nothing and never throws when vibration is missing", () => {
    const haptics = createHaptics({ vibrate: null, storage: null });
    expect(haptics.supported).toBe(false);
    expect(haptics.play("tap", 0)).toBe(false);
  });

  test("plays short patterns, can be turned off and remembers it", () => {
    const storage = new MemoryStorage();
    const seen: number[][] = [];
    const haptics = createHaptics({ vibrate: (p) => (seen.push([...p]), true), storage });
    expect(haptics.play("perfect", 0)).toBe(true);
    expect(seen).toEqual([[...HAPTIC_PATTERNS.perfect]]);
    haptics.setEnabled(false);
    expect(haptics.play("tap", 1000)).toBe(false);
    expect(createHaptics({ vibrate: () => true, storage }).enabled).toBe(false);
  });

  test("throttles bursts and survives a vibrate that throws", () => {
    const seen: number[][] = [];
    const haptics = createHaptics({ vibrate: (p) => (seen.push([...p]), true), storage: null });
    expect(haptics.play("tap", 0)).toBe(true);
    expect(haptics.play("tap", 10)).toBe(false);
    expect(haptics.play("tap", 100)).toBe(true);
    const broken = createHaptics({
      vibrate: () => {
        throw new Error("blocked");
      },
      storage: null,
    });
    expect(broken.play("tap", 0)).toBe(false);
  });

  test("every pattern is short", () => {
    for (const name of HAPTIC_NAMES) {
      const pattern = HAPTIC_PATTERNS[name];
      expect(pattern.length).toBeGreaterThan(0);
      expect(pattern.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(400);
      for (const ms of pattern) expect(Number.isInteger(ms) && ms > 0).toBe(true);
    }
  });
});

describe("reduced motion preference", () => {
  test("reads the media query and defaults to full motion", () => {
    const query = (matches: boolean) => () => ({ matches }) as MediaQueryList;
    expect(prefersReducedMotion(query(true))).toBe(true);
    expect(prefersReducedMotion(query(false))).toBe(false);
    expect(prefersReducedMotion(null)).toBe(false);
    expect(
      prefersReducedMotion(() => {
        throw new Error("no media");
      }),
    ).toBe(false);
  });
});
