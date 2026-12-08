export const SOUND_NAMES = [
  "tap", "good", "great", "perfect", "miss", "hit", "combo", "countdown", "go", "start", "end", "victory", "tick",
] as const;
export type SoundName = (typeof SOUND_NAMES)[number];

export type Wave = "sine" | "square" | "sawtooth" | "triangle";

interface VoiceTiming {
  /** Seconds after the trigger. */
  readonly start: number;
  readonly duration: number;
  /** Peak gain, 0 to 1. */
  readonly gain: number;
  readonly attack?: number;
}

export interface ToneVoice extends VoiceTiming {
  readonly kind: "tone";
  readonly wave: Wave;
  readonly freq: number;
  readonly freqEnd?: number;
}

export interface NoiseVoice extends VoiceTiming {
  readonly kind: "noise";
  readonly filter: "lowpass" | "highpass" | "bandpass";
  readonly freq: number;
  readonly freqEnd?: number;
  readonly q?: number;
}

export type Voice = ToneVoice | NoiseVoice;

const tone = (wave: Wave, freq: number, start: number, duration: number, gain: number, freqEnd?: number): ToneVoice =>
  freqEnd === undefined ? { kind: "tone", wave, freq, start, duration, gain } : { kind: "tone", wave, freq, start, duration, gain, freqEnd };

const noise = (filter: NoiseVoice["filter"], freq: number, start: number, duration: number, gain: number, freqEnd?: number): NoiseVoice =>
  freqEnd === undefined ? { kind: "noise", filter, freq, start, duration, gain, q: 1 } : { kind: "noise", filter, freq, start, duration, gain, q: 1, freqEnd };

// Note frequencies in hertz.
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const B5 = 987.77;
const C6 = 1046.5;
const E6 = 1318.51;
const G6 = 1567.98;
const C7 = 2093;

const BANK: Readonly<Record<Exclude<SoundName, "combo">, readonly Voice[]>> = {
  tap: [tone("triangle", 1100, 0, 0.05, 0.35, 720), noise("highpass", 3000, 0, 0.02, 0.12)],
  good: [tone("triangle", G5, 0, 0.09, 0.35), tone("triangle", C6, 0.06, 0.14, 0.35)],
  great: [tone("triangle", G5, 0, 0.08, 0.32), tone("triangle", B5, 0.05, 0.08, 0.32), tone("triangle", E6, 0.1, 0.16, 0.34)],
  perfect: [
    tone("triangle", C6, 0, 0.16, 0.3),
    tone("triangle", E6, 0.045, 0.16, 0.3),
    tone("triangle", G6, 0.09, 0.16, 0.3),
    tone("triangle", C7, 0.135, 0.3, 0.32),
    tone("sine", C7 * 2, 0.135, 0.25, 0.08),
    noise("highpass", 6500, 0.12, 0.3, 0.07),
  ],
  miss: [tone("square", 196, 0, 0.2, 0.14, 98), tone("triangle", 98, 0, 0.26, 0.32, 70)],
  hit: [tone("sine", 160, 0, 0.16, 0.75, 48), noise("lowpass", 1800, 0, 0.09, 0.45, 400)],
  countdown: [tone("square", 660, 0, 0.09, 0.16), tone("sine", 1320, 0, 0.06, 0.08)],
  go: [tone("square", 1320, 0, 0.22, 0.14), tone("triangle", 660, 0, 0.26, 0.28), noise("bandpass", 3000, 0, 0.16, 0.1)],
  start: [noise("bandpass", 400, 0, 0.36, 0.28, 3000), tone("triangle", 330, 0.05, 0.3, 0.22, 880)],
  end: [tone("triangle", G5, 0, 0.18, 0.3), tone("triangle", E5, 0.14, 0.18, 0.3), tone("triangle", C5, 0.28, 0.42, 0.32), tone("sine", 130.81, 0.28, 0.45, 0.2)],
  victory: [
    tone("triangle", C5, 0, 0.12, 0.28),
    tone("triangle", E5, 0.1, 0.12, 0.28),
    tone("triangle", G5, 0.2, 0.12, 0.28),
    tone("triangle", C6, 0.3, 0.5, 0.32),
    tone("sine", C5, 0.3, 0.6, 0.12),
    tone("sine", E5, 0.3, 0.6, 0.12),
    tone("sine", G5, 0.3, 0.6, 0.12),
    noise("highpass", 7000, 0.3, 0.4, 0.06),
  ],
  tick: [tone("sine", 1800, 0, 0.025, 0.14)],
};

const PENTATONIC = [0, 2, 4, 7, 9] as const;
export const MAX_COMBO_STEP = 15;

// A combo climbs a major pentatonic scale from C5, one note per step, up to about three octaves.
function comboVoices(step: number): readonly Voice[] {
  const s = Math.min(MAX_COMBO_STEP, Math.max(1, Math.floor(Number.isFinite(step) ? step : 1))) - 1;
  const semitones = PENTATONIC[s % PENTATONIC.length]! + 12 * Math.floor(s / PENTATONIC.length);
  const freq = C5 * Math.pow(2, semitones / 12);
  return [tone("triangle", freq, 0, 0.12, 0.32), tone("sine", freq * 2, 0.01, 0.1, 0.12)];
}

const transpose = (voice: Voice, pitch: number): Voice =>
  voice.freqEnd === undefined
    ? { ...voice, freq: voice.freq * pitch }
    : { ...voice, freq: voice.freq * pitch, freqEnd: voice.freqEnd * pitch };

/** The voices of a sound. `pitch` multiplies every frequency; `step` drives the combo scale. */
export function soundRecipe(name: SoundName, pitch = 1, step = 1): readonly Voice[] {
  const voices = name === "combo" ? comboVoices(step) : BANK[name];
  const factor = Number.isFinite(pitch) && pitch > 0 ? pitch : 1;
  return factor === 1 ? voices : voices.map((v) => transpose(v, factor));
}
