// Game feel. A pure detector turns two successive states into events; the Feel object turns
// each event into its full chain: particles, camera, sound, vibration, words and springs.

import {
  createJuice,
  sharedAudioBus,
  sharedHaptics,
  SPRING,
  stepSpring,
  type HapticSink,
  type Juice,
  type RenderFrame,
  type SoundName,
  type SoundSink,
  type SpringState,
} from "@baton/engine";
import type { FloatTone } from "@baton/art";
import type { AimPreview } from "./aim";
import { FP, OUTCOME_CLEAN, OUTCOME_MISS, OUTCOME_RIM, OUTCOME_TIMEOUT, POWER_MAX, type Outcome } from "./rules-physics";
import { CLEAN_POINTS, STREAK_BONUS_FROM } from "./rules-score";
import { AIM_TIMEOUT_TICKS, PHASE_AIM, PHASE_FLIGHT, PHASE_OVER, PHASE_RESULT, type SuggestionState } from "./rules";
import { createTrail, type Trail } from "./render-baton";
import type { BoxJiggle } from "./render-box";
import { FLOOR_Y, LX, LY, coupleAt, rimPoint, type BatonView, type BoxPlace } from "./view";

export type SbEvent =
  | { readonly kind: "launch"; readonly power: number }
  | { readonly kind: "land"; readonly outcome: Outcome; readonly points: number; readonly streak: number; readonly lostStreak: number; readonly x: number; readonly y: number }
  | { readonly kind: "next" }
  | { readonly kind: "warn"; readonly secondsLeft: number }
  | { readonly kind: "over"; readonly score: number };

const secondsLeft = (s: SuggestionState): number => Math.ceil((AIM_TIMEOUT_TICKS - (s.tick - s.phaseTick)) / 60);

/** Pure: what the player should feel between two successive states. */
export function detectEvents(prev: SuggestionState, next: SuggestionState): readonly SbEvent[] {
  const out: SbEvent[] = [];
  if (prev.phase === PHASE_AIM && next.phase === PHASE_FLIGHT) out.push({ kind: "launch", power: next.shot.power });
  if (prev.phase !== PHASE_RESULT && next.phase === PHASE_RESULT) {
    const box = coupleAt(next, next.throwIndex);
    const at = next.shot.outcome === OUTCOME_RIM ? rimPoint(next) : { x: box.boxX / FP, y: box.boxTop / FP };
    out.push({ kind: "land", outcome: next.shot.outcome, points: next.lastPoints, streak: next.tally.streak, lostStreak: prev.tally.streak, ...at });
  }
  if (prev.phase === PHASE_RESULT && next.phase === PHASE_AIM) out.push({ kind: "next" });
  if (prev.phase !== PHASE_OVER && next.phase === PHASE_OVER) out.push({ kind: "over", score: next.tally.score });
  if (prev.phase === PHASE_AIM && next.phase === PHASE_AIM && prev.throwIndex === next.throwIndex) {
    const before = secondsLeft(prev);
    const now = secondsLeft(next);
    if (now < before && now <= 3 && now > 0) out.push({ kind: "warn", secondsLeft: now });
  }
  return out;
}

export interface FloatText {
  readonly text: string;
  readonly sub?: string;
  readonly tone: FloatTone;
  readonly x: number;
  readonly y: number;
  readonly bornMs: number;
  readonly life: number;
  readonly size: number;
  readonly burst: boolean;
}

export interface FeelOptions {
  readonly sound?: SoundSink | null;
  readonly haptics?: HapticSink | null;
  readonly random?: () => number;
  readonly reducedMotion?: boolean;
}

interface Delayed {
  readonly atMs: number;
  readonly name: SoundName;
  readonly pitch: number;
  readonly step: number;
}

export interface Fallen {
  readonly x: number;
  readonly y: number;
  readonly facing: 1 | -1;
}

export interface Pow {
  readonly word: string;
  readonly x: number;
  readonly y: number;
  readonly bornMs: number;
}

const POWER_STEP = 30;
const MAX_FALLEN = 6;
const MAX_TEXTS = 8;
/** Words never start above this line, so they rise under the HUD, not into it. */
const TEXT_TOP = 150;

export class Feel {
  readonly juice: Juice<SuggestionState>;
  readonly trail: Trail = createTrail();
  texts: readonly FloatText[] = [];
  /** Missed batons left on the floor, oldest first. */
  fallen: readonly Fallen[] = [];
  pows: readonly Pow[] = [];
  private lastLying: Fallen | null = null;
  bestStreak = 0;
  inviteFade = 1;
  private squash: SpringState = { value: 1, velocity: 0 };
  private tilt: SpringState = { value: 0, velocity: 0 };
  private glow = 0;
  private pop = 0;
  private delayed: Delayed[] = [];
  private lastAim: AimPreview | null = null;
  private powerStep = 0;
  private floorDone = -1;
  private streakBefore = 0;
  private dragged = false;
  private speedUntil = 0;
  private readonly sound: SoundSink | null;
  private readonly haptics: HapticSink | null;

  constructor(o: FeelOptions) {
    this.sound = o.sound === undefined ? sharedAudioBus() : o.sound;
    this.haptics = o.haptics === undefined ? sharedHaptics() : o.haptics;
    this.juice = createJuice<SuggestionState>({
      onInput: null,
      sound: null,
      haptics: null,
      ...(o.random === undefined ? {} : { random: o.random }),
      ...(o.reducedMotion === undefined ? {} : { reducedMotion: o.reducedMotion }),
    });
  }

  get jiggle(): BoxJiggle {
    return { squash: this.squash.value, tilt: this.tilt.value, glow: this.glow };
  }

  get scorePop(): number {
    return this.pop;
  }

  get now(): number {
    return this.juice.timeMs;
  }

  /** Advances every effect by the frame time and fires the chains of this frame. */
  update(frame: RenderFrame<SuggestionState>, aim: AimPreview | null, baton: BatonView, box: BoxPlace): void {
    const dt = frame.dtMs;
    this.juice.advance(dt);
    this.squash = stepSpring(this.squash, 1, SPRING.bouncy, dt);
    this.tilt = stepSpring(this.tilt, 0, SPRING.wobbly, dt);
    this.glow = Math.max(0, this.glow - dt / 600);
    this.pop = Math.max(0, this.pop - dt / 350);
    this.texts = this.texts.filter((t) => (this.now - t.bornMs) / 1000 < t.life);
    this.pows = this.pows.filter((p) => this.now - p.bornMs < 600);
    this.flushSounds();
    let previous = frame.before;
    for (const next of frame.steps) {
      for (const e of detectEvents(previous, next)) this.fire(e, box);
      previous = next;
    }
    if (frame.state.phase === PHASE_AIM) this.streakBefore = frame.state.tally.streak;
    this.aimChain(frame.state, aim);
    this.floorChain(frame.state, baton);
    if (baton.mode === "lying") this.lastLying = { x: baton.x, y: baton.y, facing: Math.cos(baton.angle) >= 0 ? 1 : -1 };
    if (baton.mode === "flying") this.trail.push(baton.x, baton.y, baton.length);
    else this.trail.clear();
    if (this.now < this.speedUntil) this.juice.speed((this.speedUntil - this.now) / 160);
    this.bestStreak = Math.max(this.bestStreak, frame.state.tally.streak);
    const fading = this.dragged || frame.state.throwIndex > 0 || frame.state.phase !== PHASE_AIM;
    this.inviteFade = fading ? Math.max(0, this.inviteFade - dt / 250) : 1;
  }

  private play(name: SoundName, pitch = 1, delayMs = 0, step = 0): void {
    if (delayMs <= 0) this.sound?.play(name, { pitch, step });
    else this.delayed = [...this.delayed, { atMs: this.now + delayMs, name, pitch, step }];
  }

  private flushSounds(): void {
    if (this.delayed.length === 0) return;
    const due = this.delayed.filter((d) => d.atMs <= this.now);
    this.delayed = this.delayed.filter((d) => d.atMs > this.now);
    for (const d of due) this.sound?.play(d.name, { pitch: d.pitch, step: d.step });
  }

  private buzz(name: Parameters<HapticSink["play"]>[0]): void {
    this.haptics?.play(name, this.now);
  }

  say(text: string, x: number, y: number, tone: FloatTone, size: number, extra: { sub?: string; life?: number; burst?: boolean } = {}): void {
    const t: FloatText = { text, tone, x, y: Math.max(TEXT_TOP, y), bornMs: this.now, life: extra.life ?? 1.1, size, burst: extra.burst ?? false, ...(extra.sub === undefined ? {} : { sub: extra.sub }) };
    this.texts = [...this.texts.slice(-(MAX_TEXTS - 1)), t];
  }

  /** Arming: a click on the first touch, then a rising tick at every step of power. */
  private aimChain(state: SuggestionState, aim: AimPreview | null): void {
    if (state.phase !== PHASE_AIM) {
      this.lastAim = null;
      this.powerStep = 0;
      return;
    }
    if (aim !== null && this.lastAim === null) {
      this.dragged = true;
      this.play("tap", 0.7);
      this.buzz("tap");
      this.juice.rings.spawn(LX, LY, { radius: 22, color: "#8af0b4", durationMs: 260, width: 4 });
    }
    if (aim !== null) {
      const step = Math.floor(aim.power / POWER_STEP);
      if (step > this.powerStep) {
        this.play("tick", 0.7 + step * 0.09);
        if (step % 2 === 0) this.buzz("tap");
      }
      this.powerStep = step;
    } else this.powerStep = 0;
    this.lastAim = aim;
  }

  /** A miss meets the floor: the thud, the dust, the jolt. */
  private floorChain(state: SuggestionState, baton: BatonView): void {
    if (state.shot.outcome !== OUTCOME_MISS || state.phase === PHASE_AIM) return;
    if (baton.mode !== "bouncing" && baton.mode !== "lying") return;
    if (this.floorDone === state.throwIndex) return;
    this.floorDone = state.throwIndex;
    const onScreen = baton.x > -10 && baton.x < 370;
    this.play("hit", onScreen ? 0.5 : 0.42);
    this.play("tick", 0.45, 90);
    this.play("miss", 1, 120);
    this.buzz("miss");
    const lost = this.streakBefore >= 2;
    this.say("MISSED", Math.max(80, Math.min(280, baton.x)), Math.min(baton.y, FLOOR_Y) - 70, "coral", 80, lost ? { sub: "STREAK LOST" } : {});
    if (!onScreen) return;
    this.pow("THUD!", baton.x, baton.y - 6);
    this.juice.camera.addTrauma(0.32);
    this.juice.particles.emit({ kind: "dust", x: baton.x, y: baton.y + 4, count: 12, speed: 120, colors: ["#edf4eb", "#d9cfb6"], angle: -Math.PI / 2, spread: Math.PI });
  }

  private fire(e: SbEvent, box: BoxPlace): void {
    if (e.kind === "launch") this.onLaunch(e.power);
    else if (e.kind === "land") this.onLand(e, box);
    else if (e.kind === "next") {
      this.play("tick", 0.55);
      this.keepFallen();
    }
    else if (e.kind === "warn") {
      this.play("countdown", e.secondsLeft === 1 ? 1.25 : 1);
      this.buzz("countdown");
    } else this.onOver(e.score);
  }

  private onLaunch(power: number): void {
    const k = power / POWER_MAX;
    this.play("start", 0.85 + 0.45 * k);
    this.buzz("light");
    this.juice.camera.addTrauma(0.06 + 0.1 * k);
    this.juice.camera.punch(0.025, LX, LY);
    this.juice.particles.emit({ kind: "dust", x: LX, y: 636, count: 7, speed: 90, angle: -Math.PI / 2, spread: Math.PI * 0.9 });
    this.juice.rings.spawn(LX, LY, { radius: 34, color: "#ffffff", durationMs: 220, width: 5 });
    this.speedUntil = this.now + 160;
  }

  private onLand(e: Extract<SbEvent, { kind: "land" }>, box: BoxPlace): void {
    if (e.outcome === OUTCOME_CLEAN) this.onClean(e, box);
    else if (e.outcome === OUTCOME_RIM) this.onRim(e);
    else if (e.outcome === OUTCOME_TIMEOUT) {
      this.play("miss", 0.85);
      this.buzz("miss");
      this.say("TOO SLOW", LX, 470, "coral", 70, e.lostStreak >= 2 ? { sub: "STREAK LOST" } : {});
    }
  }

  private onClean(e: Extract<SbEvent, { kind: "land" }>, box: BoxPlace): void {
    const doubled = e.points > CLEAN_POINTS;
    const first = e.streak === STREAK_BONUS_FROM;
    this.play("hit", 0.85);
    this.play(doubled ? "perfect" : "great", 1, 40);
    if (doubled) this.play("combo", 1, 120, e.streak);
    this.buzz(doubled ? "perfect" : "success");
    this.juice.camera.punch(doubled ? 0.08 : 0.05, box.x, box.top, 60, 300);
    this.juice.camera.addTrauma(doubled ? 0.22 : 0.12);
    const up = -Math.PI / 2;
    this.juice.particles.emit({ kind: "confetti", x: box.x, y: box.top, count: doubled ? 34 : 20, angle: up, spread: 1.3, speed: 560 });
    this.juice.particles.emit({ kind: "spark", x: box.x, y: box.top, count: 14, colors: ["#ffd98a", "#ffffff", "#8af0b4"], angle: up, spread: 2.2 });
    if (doubled) this.juice.particles.emit({ kind: "bill", x: box.x, y: box.top - 4, count: 7, angle: up, spread: 1.6, speed: 300 });
    this.juice.rings.spawn(box.x, box.top, { radius: doubled ? 64 : 44, color: doubled ? "#e8bc60" : "#8af0b4", durationMs: 360, width: 6 });
    if (doubled) this.juice.flash.trigger("#fff7d6", 0.18);
    this.squash = { value: this.squash.value, velocity: this.squash.velocity - 7 };
    this.glow = 1;
    this.pop = 1;
    const tx = Math.max(92, Math.min(268, box.x));
    if (doubled) this.say(`+${e.points}`, tx, box.top - 84, "gold", 96, { sub: "CLEAN  x2", burst: true, life: 1.2 });
    else this.say("CLEAN", tx, box.top - 84, "gold", 84, { sub: `+${e.points}`, burst: true });
    if (first) {
      this.say("DOUBLE POINTS!", 180, 165, "mint", 74, { sub: `${e.streak} CLEAN IN A ROW`, burst: true, life: 1.3 });
      this.play("victory", 1.2, 260);
      for (const [x, a] of [[0, -Math.PI / 3], [360, (-2 * Math.PI) / 3]] as const) this.juice.particles.emit({ kind: "confetti", x, y: 520, count: 26, speed: 760, angle: a, spread: 0.5 });
    }
  }

  private onRim(e: Extract<SbEvent, { kind: "land" }>): void {
    const side = e.x < LX ? -1 : 1;
    this.play("hit", 1.8);
    this.play("good", 1, 150);
    this.buzz("hit");
    this.juice.camera.addTrauma(0.22);
    this.juice.camera.punch(0.03, e.x, e.y, 40, 220);
    this.juice.particles.emit({ kind: "spark", x: e.x, y: e.y, count: 16, colors: ["#ffffff", "#ffd98a"], angle: -Math.PI / 2, spread: 2.6, speed: 420 });
    this.juice.rings.spawn(e.x, e.y, { radius: 26, color: "#ffffff", durationMs: 220, width: 5 });
    this.pow("CLANK!", e.x + side * 14, e.y - 10);
    this.tilt = { value: this.tilt.value, velocity: this.tilt.velocity + side * 3.2 };
    this.glow = 0.4;
    this.pop = 0.6;
    this.say("RIM", Math.max(100, Math.min(260, e.x)), e.y - 84, "cream", 78, { sub: `+${e.points}${e.lostStreak >= 2 ? "  STREAK LOST" : ""}` });
  }

  private keepFallen(): void {
    if (this.lastLying === null) return;
    this.fallen = [...this.fallen.slice(-(MAX_FALLEN - 1)), this.lastLying];
    this.lastLying = null;
  }

  private pow(word: string, x: number, y: number): void {
    this.pows = [...this.pows.slice(-3), { word, x, y, bornMs: this.now }];
  }

  private onOver(score: number): void {
    this.keepFallen();
    const great = score >= 45;
    this.play(great ? "victory" : "end", 1, 500);
    this.buzz(great ? "victory" : "gameover");
    if (great) this.juice.particles.emit({ kind: "confetti", x: 180, y: 640, count: 80, angle: -Math.PI / 2, spread: 1.6, speed: 950 });
  }
}

export const createFeel = (o: FeelOptions = {}): Feel => new Feel(o);
