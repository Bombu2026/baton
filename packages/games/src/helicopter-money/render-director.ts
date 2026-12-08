// Display-side memory of a run: the rotor's spin, the streak of centred passages, the crash and
// the victory outros, and the full feedback chain of every moment (image, sound, touch, camera).
// It reads states and the display clock only; nothing here reaches the rules.

import { createJuice, type HapticSink, type Juice, type RenderFrame, type SoundSink } from "@baton/engine";
import { PHASE_READY, type HeliState } from "./rules";
import { FP, PLAYER_X, openingOf, wallLeft } from "./rules-world";
import { detectHeli, type HeliEvent } from "./render-events";
import { ArtEffects } from "./render-fx";
import { coinSpots, ART } from "./render-world";
import { COUNT_DELAY_S, COUNT_S, countedScore } from "./render-card";
import { SCORE_AT, calloutAbove } from "./render-hud";
import type { Contact } from "./render-view";

const GOLD_SPARKS = ["#fff0b8", "#f2c14e", "#ffffff"] as const;
const MINT_SPARKS = ["#b1ffce", "#5aea98", "#ffffff"] as const;
const CONFETTI = ["#f2c14e", "#5aea98", "#8af0b4", "#ffffff", "#ff7d66"] as const;
/** When the end card shows, ms after the end of the run. */
export const CARD_AT_CRASH_MS = 950;
export const CARD_AT_TIME_UP_MS = 1150;
const ROTOR_FLIGHT = 15;
const ROTOR_READY = 12;
const ROTOR_TAP = 46;
const ROTOR_DECAY_MS = 230;
const LAUNCH_SPEED_MS = 380;
const TICK_GAP_MS = 55;

interface Scheduled {
  readonly at: number;
  readonly run: () => void;
}

export interface Callout {
  /** True when it floats above the CEO, false below: chosen once, so it never jumps sides. */
  readonly above: boolean;
  readonly centered: boolean;
  readonly at: number;
}

export interface Outro {
  readonly kind: "crash" | "timeup";
  readonly contact: Contact | null;
  /** CEO centre at the end, logical pixels. */
  readonly y: number;
}

export interface DirectorOptions {
  readonly sound: SoundSink | null;
  readonly haptics: HapticSink | null;
  readonly random: () => number;
  readonly reducedMotion: boolean | undefined;
  /** Counts the score up on the end card. Off when the page shows the result instead. */
  readonly countUp?: boolean;
}

export class Director {
  readonly juice: Juice<HeliState>;
  readonly fx: ArtEffects;
  rotorAngle = 0;
  rotorRate = ROTOR_READY;
  streak = 0;
  streakAt = Number.NEGATIVE_INFINITY;
  launchAt = Number.NaN;
  scoreKick = 0;
  shownScore = 0;
  shownProgress = 0;
  callout: Callout | null = null;
  outro: Outro | null = null;
  private queue: Scheduled[] = [];
  private lastCountTick = Number.NEGATIVE_INFINITY;
  private lastCounted = -1;
  private landed = false;
  private puffAt = 0;
  private readonly o: DirectorOptions;

  constructor(o: DirectorOptions) {
    this.o = o;
    this.fx = new ArtEffects(o.random);
    this.juice = createJuice<HeliState>({
      onInput: null,
      sound: o.sound,
      haptics: o.haptics,
      random: o.random,
      ...(o.reducedMotion === undefined ? {} : { reducedMotion: o.reducedMotion }),
    });
  }

  get now(): number {
    return this.juice.timeMs;
  }

  /** Rotor blur, 0.35 when idling to 1 right after a tap. */
  /** Speed lines right after the launch, 0 when none. Read at paint time. */
  get launchRush(): number {
    const age = this.now - this.launchAt;
    return age >= 0 && age < LAUNCH_SPEED_MS ? 0.6 * (1 - age / LAUNCH_SPEED_MS) : 0;
  }

  get rotorBlur(): number {
    return Math.max(0.35, Math.min(1, (this.rotorRate - 8) / 30));
  }

  update(frame: RenderFrame<HeliState>, sputter: number): void {
    const dt = Math.max(0, Math.min(250, frame.dtMs));
    this.juice.update(frame);
    this.fx.update(dt);
    const target = frame.state.phase === PHASE_READY ? ROTOR_READY - 8 * sputter : ROTOR_FLIGHT;
    this.rotorRate = target + (this.rotorRate - target) * Math.exp(-dt / ROTOR_DECAY_MS);
    this.rotorAngle += (this.rotorRate * dt) / 1000;
    this.scoreKick *= Math.exp(-dt / 140);
    this.scoreKick += this.fx.takeArrivals() * 0.35;
    const toward = (shown: number, goal: number, ms: number): number => shown + (goal - shown) * (1 - Math.exp(-dt / ms));
    this.shownScore = toward(this.shownScore, frame.state.score, 70);
    if (Math.abs(frame.state.score - this.shownScore) < 0.5) this.shownScore = frame.state.score;
    this.shownProgress = toward(this.shownProgress, frame.state.passes, 160);
    let previous = frame.before;
    for (const next of frame.steps) {
      for (const event of detectHeli(previous, next)) this.play(event, next);
      previous = next;
    }
    if (sputter > 0.15 && this.now - this.puffAt > 260) this.sputterPuff(frame.state);
    this.runQueue();
    if (frame.finished && this.o.countUp !== false) this.countUp(frame);
  }

  private later(ms: number, run: () => void): void {
    this.queue.push({ at: this.now + ms, run });
  }

  private runQueue(): void {
    const due = this.queue.filter((q) => q.at <= this.now);
    if (due.length === 0) return;
    this.queue = this.queue.filter((q) => q.at > this.now);
    for (const q of due) q.run();
  }

  private sound(name: Parameters<SoundSink["play"]>[0], pitch = 1, step = 1): void {
    this.o.sound?.play(name, { pitch, step });
  }

  private haptic(name: Parameters<HapticSink["play"]>[0]): void {
    this.o.haptics?.play(name, this.now);
  }

  private play(e: HeliEvent, state: HeliState): void {
    switch (e.kind) {
      case "tap":
        return this.onTap(e.y, e.first, e.count);
      case "autostart":
        this.launchAt = this.now;
        return this.sound("tick", 0.5);
      case "sample":
        return this.onSample(e.wall, e.centered, state);
      case "pass":
        return this.onPass(e.y, e.centered);
      case "crash":
        return this.onCrash(e.contact, e.y);
      case "timeup":
        return this.onTimeUp(e.y);
      case "second":
        this.sound(e.left <= 3 ? "countdown" : "tick", e.left <= 3 ? 1 : 1.3);
        if (e.left <= 3) this.haptic("countdown");
        return;
    }
  }

  private onTap(y: number, first: boolean, count: number): void {
    const r = this.o.random;
    this.rotorRate = ROTOR_TAP;
    this.fx.puff(PLAYER_X * ART - 30, y * ART + 40, 1);
    this.juice.particles.emit({ kind: "dust", x: PLAYER_X - 6, y: y + 26, count: 3, angle: Math.PI / 2 + 0.5, spread: 1, speed: 90, colors: ["#ffffff"], size: 5 });
    if (count % 2 === 1) {
      this.fx.emit({ kind: count % 6 === 1 ? "coin" : "bill", x: PLAYER_X * ART - 40, y: y * ART + 10, vx: -380 - 160 * r(), vy: -120 - 160 * r() });
    }
    this.sound("tap", 0.56 + 0.08 * r());
    this.haptic("tap");
    if (!first) return;
    this.launchAt = this.now;
    this.sound("start", 1.1);
    this.juice.camera.punch(0.025, PLAYER_X, y, 40, 260);
  }

  private onSample(wall: number, centered: boolean, state: HeliState): void {
    const left = wallLeft(wall, state.flightTicks) / FP;
    const spots = coinSpots({ index: wall, left, center: state.heights[wall] ?? 0, opening: openingOf(wall), coins: true });
    const r = this.o.random;
    if (centered) {
      this.streak += 1;
      this.streakAt = this.now;
      spots.forEach(([x, y], i) => this.fx.fly(x, y, SCORE_AT.x, SCORE_AT.y - 40, i * 45));
      // Fast and few, from just above the coins: they clear his face within a few frames.
      for (const [x, y] of spots) this.juice.particles.emit({ kind: "spark", x: x / ART, y: y / ART - 8, count: 3, colors: GOLD_SPARKS, speed: 560, angle: -Math.PI / 2 + 0.4, spread: 1.2 });
      this.juice.camera.punch(0.012, PLAYER_X, state.y / FP, 30, 200);
      this.sound("combo", 1, Math.min(15, this.streak));
      this.haptic("light");
      return;
    }
    this.streak = 0;
    for (const [x, y] of spots) this.fx.emit({ kind: "coin", x, y, vx: -360 + (r() - 0.5) * 160, vy: -260 - 200 * r(), scale: 0.78 });
    this.sound("tick", 0.55);
  }

  private onPass(y: number, centered: boolean): void {
    this.callout = { above: calloutAbove(y * ART), centered, at: this.now };
    this.juice.particles.emit({ kind: "spark", x: PLAYER_X - 10, y, count: centered ? 10 : 6, colors: centered ? GOLD_SPARKS : MINT_SPARKS, speed: 300, angle: Math.PI, spread: 2.2 });
    this.sound(centered ? "great" : "good");
    this.haptic(centered ? "success" : "light");
  }

  private onCrash(contact: Contact, y: number): void {
    const r = this.o.random;
    this.outro = { kind: "crash", contact, y };
    this.streak = 0;
    this.juice.camera.addTrauma(0.62);
    this.juice.camera.punch(0.08, contact.x, contact.y, 110, 380);
    this.juice.flash.trigger("#ffffff", 0.32, 160);
    this.juice.particles.emit({ kind: "spark", x: contact.x, y: contact.y, count: 18, colors: ["#ffffff", "#fff0b8", "#f2c14e"], speed: 560 });
    this.juice.particles.emit({ kind: "dust", x: contact.x, y: contact.y, count: 8, colors: ["#edf4eb"], speed: 120 });
    for (let i = 0; i < 12; i++) {
      const a = r() * Math.PI * 2;
      const s = 300 + 500 * r();
      this.fx.emit({ kind: i % 3 === 0 ? "coin" : "bill", x: PLAYER_X * ART, y: y * ART - 20, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 400, life: 2600 });
    }
    this.sound("hit", 0.85);
    this.haptic("hit");
    this.later(420, () => {
      this.sound("end");
      this.haptic("gameover");
    });
  }

  private onTimeUp(y: number): void {
    this.outro = { kind: "timeup", contact: null, y };
    const colors = CONFETTI;
    this.juice.particles.emit({ kind: "confetti", x: 0, y: 470, count: 40, colors, speed: 820, angle: -Math.PI / 3, spread: 0.6 });
    this.juice.particles.emit({ kind: "confetti", x: 360, y: 470, count: 40, colors, speed: 820, angle: (-2 * Math.PI) / 3, spread: 0.6 });
    this.juice.flash.trigger("#fff0b8", 0.3, 220);
    this.sound("victory");
    this.haptic("victory");
  }

  private sputterPuff(state: HeliState): void {
    this.puffAt = this.now;
    const y = state.y / FP;
    this.juice.particles.emit({ kind: "dust", x: PLAYER_X - 16, y: y - 40, count: 2, colors: ["#b9b4c4", "#dcd8e6"], speed: 50, angle: -Math.PI / 2, spread: 1.2, size: 7 });
    this.sound("tick", 0.4 + 0.1 * this.o.random());
  }

  private countUp(frame: RenderFrame<HeliState>): void {
    const cardAt = this.outro?.kind === "timeup" ? CARD_AT_TIME_UP_MS : CARD_AT_CRASH_MS;
    const t = (frame.finishedForMs - cardAt) / 1000;
    if (t < COUNT_DELAY_S) return;
    const value = countedScore(frame.state.score, t);
    if (value !== this.lastCounted && this.now - this.lastCountTick >= TICK_GAP_MS && t < COUNT_DELAY_S + COUNT_S) {
      this.sound("tick", 1 + 0.5 * Math.min(1, (t - COUNT_DELAY_S) / COUNT_S));
      this.lastCountTick = this.now;
    }
    this.lastCounted = value;
    if (this.landed || t < COUNT_DELAY_S + COUNT_S) return;
    this.landed = true;
    this.juice.particles.emit({ kind: this.outro?.kind === "timeup" ? "confetti" : "spark", x: 180, y: 312, count: 24, colors: GOLD_SPARKS, speed: 520 });
    this.sound("good", 1.5);
    this.haptic("success");
  }
}
