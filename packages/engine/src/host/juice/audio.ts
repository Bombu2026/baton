import { browserStorage, loadFeelPrefs, updateFeelPrefs, type FeelPrefs, type PrefsStorage } from "./prefs";
import { soundRecipe, type NoiseVoice, type SoundName, type ToneVoice, type Voice } from "./sounds";

export type AudioStatus = "unavailable" | "locked" | "suspended" | "running";

export interface PlayOptions {
  /** Multiplies every frequency. */
  readonly pitch?: number;
  /** Combo step: higher steps play higher notes. */
  readonly step?: number;
  /** 0 to 1, on top of the master volume. */
  readonly volume?: number;
}

export interface SoundSink {
  play(name: SoundName, options?: PlayOptions): boolean;
}

export interface AudioBus extends SoundSink {
  readonly status: AudioStatus;
  readonly muted: boolean;
  readonly volume: number;
  /** Creates and resumes the audio context. Call it from a user gesture. */
  unlock(): void;
  /** Unlocks on the first pointer, key or touch on the target, then lets go. Returns a detach. */
  unlockOn(target: EventTarget): () => void;
  setMuted(muted: boolean): void;
  toggleMute(): boolean;
  setVolume(volume: number): void;
}

export interface AudioBusDeps {
  /** null means no Web Audio. Defaults to the browser's AudioContext when there is one. */
  readonly createContext?: (() => AudioContext | null) | null;
  readonly storage?: PrefsStorage | null;
  readonly random?: () => number;
}

const MAX_VOICES = 24;
const MIN_REPEAT_S = 0.03;
const LEAD_S = 0.004;
const TAIL_S = 0.03;
const FLOOR = 0.0001;
const MASTER_RAMP_S = 0.015;
const NOISE_SECONDS = 1;
const GESTURES = ["pointerdown", "keydown", "touchend"] as const;

/** Takes a free voice slot until `untilS`. A full bank drops the sound instead of piling up. */
export function claimVoice(slots: Float64Array, nowS: number, untilS: number): boolean {
  for (let i = 0; i < slots.length; i++) {
    if (slots[i]! <= nowS) {
      slots[i] = untilS;
      return true;
    }
  }
  return false;
}

function browserContextFactory(): (() => AudioContext | null) | null {
  if (typeof AudioContext !== "function") return null;
  return () => new AudioContext({ latencyHint: "interactive" });
}

// Rises from near silence and falls back to it: exponential ramps never touch zero, so no click.
function envelope(param: AudioParam, t0: number, voice: Voice, peak: number): void {
  const attack = voice.attack ?? Math.min(0.005, voice.duration / 4);
  param.setValueAtTime(FLOOR, t0);
  param.linearRampToValueAtTime(Math.max(FLOOR, peak), t0 + attack);
  param.exponentialRampToValueAtTime(FLOOR, t0 + voice.duration);
}

class WebAudioBus implements AudioBus {
  private prefs: FeelPrefs;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private failed = false;
  private readonly lastPlayed = new Map<SoundName, number>();
  private readonly slots = new Float64Array(MAX_VOICES);
  private readonly factory: (() => AudioContext | null) | null;
  private readonly storage: PrefsStorage | null;
  private readonly random: () => number;

  constructor(deps: AudioBusDeps) {
    this.factory = deps.createContext === undefined ? browserContextFactory() : deps.createContext;
    this.storage = deps.storage === undefined ? browserStorage() : deps.storage;
    this.random = deps.random ?? Math.random;
    this.prefs = loadFeelPrefs(this.storage);
  }

  get status(): AudioStatus {
    if (this.factory === null || this.failed) return "unavailable";
    if (this.ctx === null) return "locked";
    if (this.ctx.state === "closed") return "unavailable";
    return this.ctx.state === "running" ? "running" : "suspended";
  }

  get muted(): boolean {
    return this.prefs.muted;
  }

  get volume(): number {
    return this.prefs.volume;
  }

  unlock(): void {
    if (this.factory === null || this.failed) return;
    if (this.ctx === null && !this.open(this.factory)) return;
    const ctx = this.ctx;
    if (ctx === null || ctx.state === "running" || ctx.state === "closed") return;
    ctx.resume().catch(() => {});
    const blank = ctx.createBufferSource();
    blank.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    blank.connect(ctx.destination);
    blank.start(0);
  }

  unlockOn(target: EventTarget): () => void {
    let attached = true;
    const detach = (): void => {
      if (!attached) return;
      attached = false;
      for (const type of GESTURES) target.removeEventListener(type, onGesture, true);
    };
    // A touch grants the page its activation when the finger lifts, not when it lands: after a
    // touch down the context may still be refused, so the bus keeps listening until a gesture
    // that does grant it (a key, a mouse press, the end of a touch).
    const onGesture = (event: Event): void => {
      this.unlock();
      const kind = (event as Partial<PointerEvent>).pointerType;
      const touchDown = event.type === "pointerdown" && (kind === "touch" || kind === "pen");
      if (!touchDown) detach();
    };
    for (const type of GESTURES) target.addEventListener(type, onGesture, { capture: true, passive: true });
    return detach;
  }

  play(name: SoundName, options: PlayOptions = {}): boolean {
    const ctx = this.ctx;
    const master = this.master;
    if (this.prefs.muted || ctx === null || master === null || ctx.state === "closed") return false;
    if (ctx.state !== "running") {
      ctx.resume().catch(() => {});
      return false;
    }
    const now = ctx.currentTime;
    if (now - (this.lastPlayed.get(name) ?? Number.NEGATIVE_INFINITY) < MIN_REPEAT_S) return false;
    const voices = soundRecipe(name, options.pitch ?? 1, options.step ?? 1);
    let end = 0;
    for (const v of voices) end = Math.max(end, v.start + v.duration);
    if (!claimVoice(this.slots, now, now + LEAD_S + end + TAIL_S)) return false;
    this.lastPlayed.set(name, now);
    const level = Math.min(1, Math.max(0, options.volume ?? 1));
    for (const v of voices) {
      if (v.kind === "tone") this.tone(ctx, master, v, now + LEAD_S + v.start, level);
      else this.noiseVoice(ctx, master, v, now + LEAD_S + v.start, level);
    }
    return true;
  }

  setMuted(muted: boolean): void {
    this.patch({ muted });
  }

  toggleMute(): boolean {
    this.setMuted(!this.prefs.muted);
    return this.prefs.muted;
  }

  setVolume(volume: number): void {
    if (!Number.isFinite(volume)) return;
    this.patch({ volume: Math.min(1, Math.max(0, volume)) });
  }

  private patch(change: Partial<FeelPrefs>): void {
    this.prefs = { ...this.prefs, ...change };
    updateFeelPrefs(this.storage, change);
    const ctx = this.ctx;
    if (ctx === null || this.master === null) return;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(this.masterLevel(), ctx.currentTime, MASTER_RAMP_S);
  }

  private masterLevel(): number {
    return this.prefs.muted ? 0 : this.prefs.volume;
  }

  // System boundary: constructing an AudioContext can throw (no device, blocked by policy).
  private open(factory: () => AudioContext | null): boolean {
    let ctx: AudioContext | null;
    try {
      ctx = factory();
    } catch {
      ctx = null;
    }
    if (ctx === null) {
      this.failed = true;
      return false;
    }
    const master = ctx.createGain();
    master.gain.value = this.masterLevel();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    master.connect(limiter);
    limiter.connect(ctx.destination);
    this.noise = this.whiteNoise(ctx);
    this.ctx = ctx;
    this.master = master;
    return true;
  }

  private whiteNoise(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * NOISE_SECONDS);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = this.random() * 2 - 1;
    return buffer;
  }

  private tone(ctx: AudioContext, out: AudioNode, v: ToneVoice, t0: number, level: number): void {
    const osc = ctx.createOscillator();
    osc.type = v.wave;
    osc.frequency.setValueAtTime(v.freq, t0);
    if (v.freqEnd !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, v.freqEnd), t0 + v.duration);
    const gain = ctx.createGain();
    envelope(gain.gain, t0, v, v.gain * level);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t0);
    osc.stop(t0 + v.duration + TAIL_S);
  }

  private noiseVoice(ctx: AudioContext, out: AudioNode, v: NoiseVoice, t0: number, level: number): void {
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = v.filter;
    filter.frequency.setValueAtTime(v.freq, t0);
    if (v.freqEnd !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(20, v.freqEnd), t0 + v.duration);
    filter.Q.value = v.q ?? 1;
    const gain = ctx.createGain();
    envelope(gain.gain, t0, v, v.gain * level);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(t0, this.random() * (NOISE_SECONDS - v.duration - TAIL_S));
    source.stop(t0 + v.duration + TAIL_S);
  }
}

export const createAudioBus = (deps: AudioBusDeps = {}): AudioBus => new WebAudioBus(deps);

let shared: AudioBus | null = null;

/** One bus for the whole page: one mute switch, one context, unlocked by the first gesture. */
export function sharedAudioBus(): AudioBus {
  if (shared !== null) return shared;
  const bus = createAudioBus();
  if (typeof window !== "undefined") bus.unlockOn(window);
  shared = bus;
  return bus;
}
