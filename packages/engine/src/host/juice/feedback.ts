import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../constants";
import { clamp01 } from "./ease";
import type { HapticName } from "./haptics";
import type { JuicePalette } from "./palette";
import type { ParticleKind } from "./particles";
import type { SoundName } from "./sounds";

export type ScoreTier = "good" | "great" | "perfect";

interface At {
  /** Logical coordinates (360 x 640) where the event happened. */
  readonly x: number;
  readonly y: number;
}

/** What a game says happened. The kit turns it into sight, sound and touch. */
export type Feedback =
  | (At & { readonly type: "tap" })
  | (At & { readonly type: "score"; readonly value: number; readonly tier?: ScoreTier; readonly label?: string })
  | (At & { readonly type: "hit"; readonly strength?: number })
  | (At & { readonly type: "miss"; readonly label?: string })
  | (At & { readonly type: "combo"; readonly count: number })
  | (At & { readonly type: "gameover"; readonly won?: boolean });

export type FeedbackType = Feedback["type"];

/** Pure: compares two successive states and lists what the player should feel. */
export type FeedbackDetector<S> = (previous: S, next: S) => readonly Feedback[];

const NONE: readonly Feedback[] = Object.freeze([]);

export function collectFeedback<S>(detect: FeedbackDetector<S> | undefined, before: S, steps: readonly S[]): readonly Feedback[] {
  if (detect === undefined || steps.length === 0) return NONE;
  let found: Feedback[] | null = null;
  let previous = before;
  for (const next of steps) {
    const events = detect(previous, next);
    if (events.length > 0) (found ??= []).push(...events);
    previous = next;
  }
  return found ?? NONE;
}

export interface BurstSpec {
  readonly kind: ParticleKind;
  readonly count: number;
  readonly colors?: readonly string[];
  readonly speed?: number;
  readonly spread?: number;
  readonly angle?: number;
}

export interface PlanText {
  readonly text: string;
  /** Offset from the event point, in logical pixels. */
  readonly dy: number;
  readonly color: string;
  readonly size: number;
  readonly durationMs: number;
  readonly delayMs: number;
}

export interface PlanRing {
  readonly radius: number;
  readonly color: string;
  readonly durationMs: number;
  readonly width: number;
}

export interface PlanSound {
  readonly name: SoundName;
  readonly pitch: number;
  readonly step: number;
}

/** Every channel an event fires. Pure data: a game can inspect or rewrite it before it plays. */
export interface JuicePlan {
  readonly x: number;
  readonly y: number;
  readonly bursts: readonly BurstSpec[];
  readonly ring: PlanRing | null;
  readonly texts: readonly PlanText[];
  /** Camera trauma to add, 0 to 1. */
  readonly shake: number;
  /** Impact zoom amount, 0.05 is a 5 % punch. */
  readonly zoom: number;
  readonly flash: { readonly color: string; readonly alpha: number } | null;
  readonly banner: { readonly text: string; readonly color: string } | null;
  readonly sound: PlanSound | null;
  readonly haptic: HapticName | null;
}

const QUIET: Omit<JuicePlan, "x" | "y"> = {
  bursts: [],
  ring: null,
  texts: [],
  shake: 0,
  zoom: 0,
  flash: null,
  banner: null,
  sound: null,
  haptic: null,
};

const sound = (name: SoundName, pitch = 1, step = 0): PlanSound => ({ name, pitch, step });
const text = (value: string, color: string, size: number, dy = NUMBER_DY, durationMs = 800, delayMs = 0): PlanText => ({ text: value, dy, color, size, durationMs, delayMs });
const UP = -Math.PI / 2;
const NUMBER_DY = -34;
const WORD_GAP = 46;
const WORD_DELAY_MS = 70;

function signed(value: number): string {
  if (value > 0) return `+${value}`;
  return value < 0 ? String(value) : "";
}

const TIER_WORD: Record<ScoreTier, string> = { good: "", great: "GREAT", perfect: "PERFECT" };

function planScore(fb: Extract<Feedback, { type: "score" }>, p: JuicePalette): Omit<JuicePlan, "x" | "y"> {
  const tier = fb.tier ?? "good";
  const color = fb.value < 0 ? p.miss : p[tier];
  const word = fb.label ?? TIER_WORD[tier];
  const number = signed(fb.value);
  const texts = [
    ...(number === "" ? [] : [text(number, tier === "good" ? p.text : color, tier === "perfect" ? 30 : 24)]),
    ...(word === "" ? [] : [text(word, color, tier === "perfect" ? 26 : 20, number === "" ? NUMBER_DY : NUMBER_DY - WORD_GAP, 900, number === "" ? 0 : WORD_DELAY_MS)]),
  ];
  const base = { ...QUIET, texts, sound: sound(tier) };
  if (tier === "good") {
    return { ...base, bursts: [{ kind: "spark", count: 8, colors: [p.good, p.spark] }], ring: { radius: 44, color: p.good, durationMs: 300, width: 5 }, haptic: "light" };
  }
  if (tier === "great") {
    return { ...base, bursts: [{ kind: "spark", count: 14, colors: [p.great, p.spark] }], ring: { radius: 56, color: p.great, durationMs: 340, width: 6 }, shake: 0.12, haptic: "success" };
  }
  return {
    ...base,
    bursts: [
      { kind: "spark", count: 18, colors: [p.perfect, p.spark, p.text] },
      { kind: "confetti", count: 26, colors: p.confetti, angle: UP },
    ],
    ring: { radius: 80, color: p.perfect, durationMs: 420, width: 8 },
    shake: 0.28,
    zoom: 0.07,
    flash: { color: p.flash, alpha: 0.3 },
    haptic: "perfect",
  };
}

function planHit(fb: Extract<Feedback, { type: "hit" }>, p: JuicePalette): Omit<JuicePlan, "x" | "y"> {
  const s = clamp01(fb.strength ?? 0.6);
  return {
    ...QUIET,
    bursts: [
      { kind: "spark", count: Math.round(8 + 10 * s), colors: [p.spark, p.text] },
      { kind: "dust", count: Math.round(3 + 4 * s), colors: [p.dust] },
    ],
    ring: { radius: 30 + 40 * s, color: p.ring, durationMs: 260, width: 6 },
    shake: 0.15 + 0.35 * s,
    zoom: 0.03 + 0.05 * s,
    flash: s > 0.5 ? { color: p.flash, alpha: 0.12 + 0.18 * s } : null,
    sound: sound("hit", 1.15 - 0.3 * s),
    haptic: "hit",
  };
}

function planEnd(won: boolean, p: JuicePalette): Omit<JuicePlan, "x" | "y"> {
  if (won) {
    return {
      ...QUIET,
      bursts: [{ kind: "confetti", count: 90, colors: p.confetti, angle: UP, spread: Math.PI * 0.7, speed: 900 }],
      shake: 0.1,
      zoom: 0.04,
      flash: { color: p.flash, alpha: 0.4 },
      sound: sound("victory"),
      haptic: "victory",
    };
  }
  return {
    ...QUIET,
    bursts: [{ kind: "dust", count: 14, colors: [p.dust] }],
    shake: 0.6,
    zoom: 0.06,
    flash: { color: p.miss, alpha: 0.3 },
    sound: sound("end"),
    haptic: "gameover",
  };
}

function planBody(fb: Feedback, p: JuicePalette): Omit<JuicePlan, "x" | "y"> {
  switch (fb.type) {
    case "tap":
      return { ...QUIET, bursts: [{ kind: "dust", count: 3, colors: [p.dust], speed: 50 }], ring: { radius: 22, color: p.ring, durationMs: 220, width: 3 }, sound: sound("tap"), haptic: "tap" };
    case "score":
      return planScore(fb, p);
    case "hit":
      return planHit(fb, p);
    case "miss":
      return { ...QUIET, bursts: [{ kind: "dust", count: 8, colors: [p.dust] }], texts: [text(fb.label ?? "MISS", p.miss, 22)], shake: 0.18, sound: sound("miss"), haptic: "miss" };
    case "combo": {
      const big = fb.count > 0 && fb.count % 5 === 0;
      return {
        ...QUIET,
        bursts: [big ? { kind: "confetti", count: 18, colors: p.confetti } : { kind: "spark", count: 6, colors: [p.great, p.spark] }],
        ring: { radius: 36, color: p.great, durationMs: 280, width: 4 },
        banner: fb.count >= 2 ? { text: `COMBO x${fb.count}`, color: p.banner } : null,
        sound: sound("combo", 1, fb.count),
        haptic: "combo",
      };
    }
    case "gameover":
      return planEnd(fb.won === true, p);
  }
}

/** Default routing of an event to every channel, proportional to its weight. */
export function planFeedback(fb: Feedback, palette: JuicePalette): JuicePlan {
  const x = Number.isFinite(fb.x) ? fb.x : LOGICAL_WIDTH / 2;
  const y = Number.isFinite(fb.y) ? fb.y : LOGICAL_HEIGHT / 2;
  return { x, y, ...planBody(fb, palette) };
}
