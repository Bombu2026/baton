// Feel: what the player hears, feels and sees move on each event. Reads tick-to-tick
// transitions of the state (never writes it) and fires the engine's juice kit, the shared
// audio bus and the haptics. Display only.

import {
  createJuice,
  sharedAudioBus,
  sharedHaptics,
  type HapticSink,
  type InputEvent,
  type Juice,
  type RenderFrame,
  type SoundName,
  type SoundSink,
} from "@baton/engine";
import { BRAND, CORAL, GOLD } from "@baton/art";
import { FALL, stageAt } from "./render-stage";
import { footStrike } from "./render-poses";
import { FEET_Y, HITSTOP, legsOf, RUNNER_TIP } from "./render-world";
import { passTheBatonGame as game, type PassState } from "./rules";
import { PASSES } from "./rules-content";
import { GRADE } from "./rules-scoring";

export interface FeelOptions {
  readonly sound?: SoundSink | null;
  readonly haptics?: HapticSink | null;
  readonly random?: () => number;
  readonly reducedMotion?: boolean;
  /** Counts the score up on the end card. Off when the page shows the result instead. */
  readonly countUp?: boolean;
}

const ART = 3;
/** End card timing, matching render.ts and the kit's card count-up. */
const CARD_MS = 900;
const COUNT_DELAY_MS = 200;
const COUNT_MS = 800;
const COUNT_TICK_MS = 60;
const CONFETTI = [GOLD.base, BRAND.baton, BRAND.mint, "#ffffff", CORAL.base] as const;

export interface Feel {
  readonly juice: Juice<PassState>;
  /** Fires the feedback of every transition in this frame. */
  update(frame: RenderFrame<PassState>): void;
}

const point = (state: PassState): { x: number; y: number } => {
  const s = stageAt(state, state.tick);
  return { x: (s.baton[0] - s.camera) / ART, y: s.baton[1] / ART };
};

class RelayFeel implements Feel {
  readonly juice: Juice<PassState>;
  private readonly sound: SoundSink | null;
  private readonly haptics: HapticSink | null;
  private readonly countUp: boolean;

  constructor(o: FeelOptions) {
    this.countUp = o.countUp !== false;
    this.sound = o.sound === undefined ? sharedAudioBus() : o.sound;
    this.haptics = o.haptics === undefined ? sharedHaptics() : o.haptics;
    this.juice = createJuice<PassState>({
      onInput: null,
      sound: this.sound,
      haptics: this.haptics,
      palette: { confetti: CONFETTI, perfect: GOLD.base, great: BRAND.baton, good: BRAND.mint, miss: CORAL.base },
      ...(o.random === undefined ? {} : { random: o.random }),
      ...(o.reducedMotion === undefined ? {} : { reducedMotion: o.reducedMotion }),
    });
  }

  update(frame: RenderFrame<PassState>): void {
    this.juice.update(frame);
    if (frame.finished && this.countUp) this.outro(frame.finishedForMs, frame.dtMs, frame.state.score);
    let prev = frame.before;
    for (const next of frame.steps) {
      this.transition(prev, next);
      prev = next;
    }
    for (const input of frame.inputs) this.input(input, frame.state);
  }

  /** The end card's score counts up with ticks climbing in pitch, then lands with a chime. */
  private outro(ms: number, dtMs: number, score: number): void {
    const from = CARD_MS + COUNT_DELAY_MS;
    const to = from + COUNT_MS;
    const before = ms - dtMs;
    if (score > 0 && ms >= from && ms < to && Math.floor(ms / COUNT_TICK_MS) !== Math.floor(before / COUNT_TICK_MS)) {
      this.play("tick", 1 + 0.6 * ((ms - from) / COUNT_MS), 0.6);
    }
    if (before < to && ms >= to) {
      this.play("good", 1.5, 0.9);
      this.buzz("success");
    }
  }

  private play(name: SoundName, pitch = 1, volume = 1, step = 0): void {
    this.sound?.play(name, { pitch, volume, step });
  }

  private buzz(name: Parameters<HapticSink["play"]>[0]): void {
    this.haptics?.play(name, this.juice.timeMs);
  }

  private input(event: InputEvent, state: PassState): void {
    if (state.lastResolvedAt === event.tick) return;
    this.juice.rings.spawn(event.x, event.y, { radius: 26, color: BRAND.cream, durationMs: 240, width: 3 });
    this.play("tap", 0.8, 0.5);
    this.buzz("tap");
  }

  private transition(prev: PassState, next: PassState): void {
    if (next.lastResolvedAt !== prev.lastResolvedAt) this.resolved(next);
    else this.ticking(prev, next);
    if (game.isOver(next) && !game.isOver(prev)) this.ended(next);
  }

  private ticking(prev: PassState, next: PassState): void {
    if (next.pass === 0 && prev.tick < next.legStart && next.tick >= next.legStart) {
      this.play("start", 1.1, 0.8);
      const p = point(next);
      this.juice.particles.emit({ kind: "dust", x: p.x - 60, y: FEET_Y / ART, count: 8, angle: Math.PI, spread: 1.2, speed: 90 });
    }
    const since = next.lastResolvedAt < 0 ? -1 : next.tick - next.lastResolvedAt;
    const last = next.grades[next.pass - 1] ?? GRADE.NONE;
    if (last === GRADE.DROPPED && since === FALL) this.landed();
    if (last !== GRADE.DROPPED && last !== GRADE.NONE && since === HITSTOP) this.released(next, last);
    if (next.pass >= PASSES || next.tick < next.legStart) return;
    const leg = legsOf(next)[next.pass];
    if (leg === undefined) return;
    const e0 = prev.tick - next.legStart;
    const e1 = next.tick - next.legStart;
    const entry = leg.approach - leg.halfWidth;
    if (e0 < entry && e1 >= entry) this.play("countdown", 1.25, 0.55);
    const s0 = footStrike(leg.start + Math.max(0, e0) * leg.speed - RUNNER_TIP);
    const s1 = footStrike(leg.start + e1 * leg.speed - RUNNER_TIP);
    if (s1 !== s0 && e1 > 0) {
      const closing = Math.min(1, Math.max(0, e1 / leg.approach));
      this.play("tick", 0.32 + 0.22 * closing, 0.35 + 0.4 * closing);
      const p = point(next);
      this.juice.particles.emit({ kind: "dust", x: p.x - 55, y: FEET_Y / ART, count: 2, angle: -Math.PI * 0.85, spread: 0.6, speed: 50, colors: ["#f6d7c8"] });
    }
  }

  private resolved(next: PassState): void {
    const grade = next.grades[next.pass - 1] ?? GRADE.NONE;
    const p = point(next);
    if (grade === GRADE.DROPPED) {
      this.play("miss", 1, 0.9);
      this.buzz("miss");
      this.juice.camera.addTrauma(0.32);
      this.juice.flash.trigger(CORAL.light, 0.12);
      this.juice.particles.emit({ kind: "dust", x: p.x, y: p.y, count: 10, colors: [BRAND.cream] });
      return;
    }
    const heat = Math.min(1, next.streak / 10);
    this.play("hit", 1.45, 0.75);
    if (grade === GRADE.PERFECT) this.perfect(p, heat);
    else if (grade === GRADE.GOOD) this.good(p, heat);
    else this.fair(p);
    if (next.streak >= 3) this.play("combo", 1, 0.8, next.streak);
    if (next.streak > 0 && next.streak % 5 === 0) {
      this.juice.banner(`${next.streak} IN A ROW!`, GOLD.base);
      this.juice.particles.emit({ kind: "bill", x: 180, y: 70, count: 16 + next.streak, angle: Math.PI / 2, spread: 2.6, speed: 220, gravity: 120 });
    }
  }

  /** After the freeze: the burst flies out as the new runner pulls away. */
  private released(next: PassState, grade: number): void {
    const p = point(next);
    const heat = Math.min(1, next.streak / 10);
    if (grade === GRADE.PERFECT) {
      this.juice.particles.emit({ kind: "spark", x: p.x, y: p.y, count: 18 + Math.round(16 * heat), colors: [GOLD.light, "#ffffff", BRAND.mintBright], speed: 640 });
      this.juice.particles.emit({ kind: "confetti", x: p.x, y: p.y - 140, count: 16 + next.streak * 3, colors: CONFETTI, angle: -Math.PI / 2, spread: 2.2, speed: 420 });
    } else if (grade === GRADE.GOOD) {
      this.juice.particles.emit({ kind: "spark", x: p.x, y: p.y, count: 12 + Math.round(8 * heat), colors: [BRAND.mint, "#ffffff"], speed: 560 });
    } else {
      this.juice.particles.emit({ kind: "spark", x: p.x, y: p.y, count: 6, colors: [BRAND.cream, GOLD.light] });
    }
    this.juice.particles.emit({ kind: "dust", x: p.x + 20, y: FEET_Y / ART, count: 5, angle: Math.PI, spread: 1, speed: 80 });
  }

  private perfect(p: { x: number; y: number }, heat: number): void {
    this.play("perfect", 1, 0.9);
    this.buzz("perfect");
    this.juice.rings.spawn(p.x, p.y, { radius: 86 + 30 * heat, color: GOLD.light, durationMs: 460, width: 4 });
    this.juice.camera.addTrauma(0.2 + 0.15 * heat);
    this.juice.camera.punch(0.08 + 0.04 * heat, p.x, p.y, 70, 300);
    this.juice.flash.trigger("#fff8e0", 0.08 + 0.05 * heat);
  }

  private good(p: { x: number; y: number }, heat: number): void {
    this.play("great", 1, 0.85);
    this.buzz("success");
    this.juice.rings.spawn(p.x, p.y, { radius: 66 + 20 * heat, color: BRAND.mint, durationMs: 360, width: 3.5 });
    this.juice.camera.addTrauma(0.12);
    this.juice.camera.punch(0.05, p.x, p.y, 50, 240);
  }

  private fair(p: { x: number; y: number }): void {
    this.play("good", 0.9, 0.75);
    this.buzz("light");
    this.juice.rings.spawn(p.x, p.y, { radius: 50, color: BRAND.cream, durationMs: 300, width: 3 });
    this.juice.camera.addTrauma(0.07);
    this.juice.camera.punch(0.03, p.x, p.y, 40, 200);
  }

  /** The dust and the CLONK are painted in the world; here the ear and the hand get it. */
  private landed(): void {
    this.play("hit", 0.55, 1);
    this.buzz("hit");
    this.juice.camera.addTrauma(0.3);
  }

  private ended(next: PassState): void {
    if (next.pass >= PASSES) {
      this.play("victory");
      this.buzz("victory");
      this.juice.particles.emit({ kind: "confetti", x: 180, y: 640, count: 70, colors: CONFETTI, angle: -Math.PI / 2, spread: Math.PI * 0.7, speed: 900 });
      this.juice.camera.punch(0.04, 180, 420, 80, 400);
      this.juice.flash.trigger("#fff8e0", 0.14);
      return;
    }
    this.play("end");
    this.buzz("gameover");
    this.juice.camera.addTrauma(0.4);
    this.juice.flash.trigger(CORAL.light, 0.16);
  }
}

export const createFeel = (o: FeelOptions = {}): Feel => new RelayFeel(o);
