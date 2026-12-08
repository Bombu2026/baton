import type { InputEvent } from "../../core/inputs";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../constants";
import type { RenderFrame } from "../types";
import { sharedAudioBus, type SoundSink } from "./audio";
import { createCamera, type Camera } from "./camera";
import { collectFeedback, planFeedback, type Feedback, type FeedbackDetector, type JuicePlan } from "./feedback";
import { sharedHaptics, type HapticSink } from "./haptics";
import { prefersReducedMotion } from "./motion-pref";
import { BATON_PALETTE, DEFAULT_FONT, mergePalette, type JuicePalette } from "./palette";
import { createParticles, type ParticleSystem } from "./particles";
import { createRings, type RingSystem } from "./rings";
import { createFlash, drawSpeedLines, type Flash, type SpeedLineOptions } from "./screen";
import {
  BANNER_ENTER_MS,
  BANNER_EXIT_MS,
  BANNER_HOLD_MS,
  countdownAt,
  countdownCue,
  countUpValue,
  drawBanner,
  drawCountdown,
  drawEndScreen,
  drawTransition,
  END_COUNT_DELAY_MS,
  END_COUNT_END_MS,
  END_COUNT_MS,
  END_SCORE_Y,
  transitionCover,
  type EndScreenSpec,
  type SequenceStyle,
  type TransitionDirection,
} from "./sequences";
import { createFloatingTexts, type FloatingTextSystem } from "./texts";
import { createTweens, type TweenScheduler } from "./tween";

export interface JuiceOptions<S> {
  /** Pure detector run on every tick-to-tick transition. */
  readonly detect?: FeedbackDetector<S>;
  /** Maps an accepted input to instant feedback. Defaults to a tap at the input point; null turns it off. */
  readonly onInput?: ((event: InputEvent) => Feedback | null) | null;
  /** Rewrites the default plan of an event, for a game's own look and sound. */
  readonly customize?: (feedback: Feedback, plan: JuicePlan) => JuicePlan;
  readonly palette?: Partial<JuicePalette>;
  readonly font?: string;
  /** Defaults to the player's prefers-reduced-motion setting. */
  readonly reducedMotion?: boolean;
  /** Defaults to the page-wide audio bus; null is silent. */
  readonly sound?: SoundSink | null;
  /** Defaults to the page-wide haptics; null turns them off. */
  readonly haptics?: HapticSink | null;
  /** Display randomness only. Defaults to Math.random. */
  readonly random?: () => number;
  readonly particleCapacity?: number;
}

export interface Juice<S> {
  /** Advances every effect by the frame time, then fires the feedback of this frame's inputs and ticks. */
  update(frame: RenderFrame<S>): readonly Feedback[];
  /** Advances every effect by dtMs of display time without reading a frame. */
  advance(dtMs: number): void;
  trigger(feedback: Feedback): void;
  /** Draws scene() under the camera with world effects, then hud(), then the screen overlays. */
  render(ctx: CanvasRenderingContext2D, scene: () => void, hud?: () => void): void;
  countdown(): void;
  banner(text: string, color?: string): void;
  transition(direction: TransitionDirection, durationMs?: number): void;
  endScreen(spec: EndScreenSpec): void;
  /** Speed lines for this frame only, 0 to 1. Call it every frame while fast. */
  speed(intensity: number): void;
  reset(): void;
  readonly timeMs: number;
  readonly reducedMotion: boolean;
  readonly palette: JuicePalette;
  readonly particles: ParticleSystem;
  readonly rings: RingSystem;
  readonly texts: FloatingTextSystem;
  readonly camera: Camera;
  readonly flash: Flash;
  readonly tweens: TweenScheduler;
}

const NONE: readonly Feedback[] = Object.freeze([]);
const MAX_DT_MS = 250;
const TICK_GAP_MS = 55;
const DEFAULT_TRANSITION_MS = 450;
const tapAt = (event: InputEvent): Feedback => ({ type: "tap", x: event.x, y: event.y });

class JuiceKit<S> implements Juice<S> {
  readonly reducedMotion: boolean;
  readonly palette: JuicePalette;
  readonly particles: ParticleSystem;
  readonly rings: RingSystem = createRings();
  readonly texts: FloatingTextSystem;
  readonly camera: Camera;
  readonly flash: Flash;
  readonly tweens: TweenScheduler = createTweens();
  // Bursts that belong to a sequence (GO, the score landing) draw above the overlays.
  private readonly overlayParticles: ParticleSystem;
  private readonly overlayRings: RingSystem = createRings(8);
  private time = 0;
  private speedLevel = 0;
  private readonly style: SequenceStyle;
  private readonly speedOptions: SpeedLineOptions;
  private countdownAge = Number.NaN;
  private countdownPrev = -1;
  private bannerAge = Number.NaN;
  private bannerText = "";
  private bannerColor: string;
  private transitionAge = Number.NaN;
  private transitionMs = DEFAULT_TRANSITION_MS;
  private direction: TransitionDirection = "in";
  private end: EndScreenSpec | null = null;
  private endAge = 0;
  private endValue = -1;
  private endLastTick = Number.NEGATIVE_INFINITY;
  private landed = false;
  private readonly o: JuiceOptions<S>;
  private readonly sound: SoundSink | null;
  private readonly haptics: HapticSink | null;
  private readonly onInput: ((event: InputEvent) => Feedback | null) | null;

  constructor(o: JuiceOptions<S>) {
    const random = o.random ?? Math.random;
    this.o = o;
    this.reducedMotion = o.reducedMotion ?? prefersReducedMotion();
    this.palette = mergePalette(BATON_PALETTE, o.palette);
    const font = o.font ?? DEFAULT_FONT;
    this.particles = createParticles(o.particleCapacity ?? 512, random);
    this.overlayParticles = createParticles(128, random);
    this.texts = createFloatingTexts(24, font);
    this.camera = createCamera({ reducedMotion: this.reducedMotion, random });
    this.flash = createFlash(this.reducedMotion);
    this.sound = o.sound === undefined ? sharedAudioBus() : o.sound;
    this.haptics = o.haptics === undefined ? sharedHaptics() : o.haptics;
    this.onInput = o.onInput === undefined ? tapAt : o.onInput;
    this.bannerColor = this.palette.banner;
    this.style = { palette: this.palette, font, width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT, reducedMotion: this.reducedMotion };
    this.speedOptions = { random, color: this.palette.text, reducedMotion: this.reducedMotion };
  }

  get timeMs(): number {
    return this.time;
  }

  update(frame: RenderFrame<S>): readonly Feedback[] {
    this.advance(frame.dtMs);
    let found: Feedback[] | null = null;
    if (this.onInput !== null) {
      for (const input of frame.inputs) {
        const fb = this.onInput(input);
        if (fb === null) continue;
        this.trigger(fb);
        (found ??= []).push(fb);
      }
    }
    for (const fb of collectFeedback(this.o.detect, frame.before, frame.steps)) {
      this.trigger(fb);
      (found ??= []).push(fb);
    }
    return found ?? NONE;
  }

  advance(dtMs: number): void {
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(dtMs, MAX_DT_MS) : 0;
    this.time += dt;
    this.particles.update(dt);
    this.rings.update(dt);
    this.overlayParticles.update(dt);
    this.overlayRings.update(dt);
    this.texts.update(dt);
    this.camera.update(dt, this.time);
    this.flash.update(dt);
    this.tweens.update(this.time);
    this.bannerAge += dt;
    this.transitionAge += dt;
    this.advanceCountdown(dt);
    this.advanceEnd(dt);
  }

  trigger(feedback: Feedback): void {
    const base = planFeedback(feedback, this.palette);
    this.play(this.o.customize === undefined ? base : this.o.customize(feedback, base));
  }

  render(ctx: CanvasRenderingContext2D, scene: () => void, hud?: () => void): void {
    ctx.save();
    this.camera.apply(ctx);
    scene();
    this.rings.draw(ctx);
    this.particles.draw(ctx);
    this.texts.draw(ctx);
    ctx.restore();
    drawSpeedLines(ctx, this.speedLevel, this.speedOptions);
    this.speedLevel = 0;
    hud?.();
    this.renderOverlays(ctx);
  }

  // Sequences run on display time. NaN ages mean "not running".
  countdown(): void {
    this.countdownAge = 0;
    this.countdownPrev = -1;
  }

  banner(text: string, color = this.palette.banner): void {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerAge = 0;
  }

  transition(direction: TransitionDirection, durationMs = DEFAULT_TRANSITION_MS): void {
    this.direction = direction;
    this.transitionMs = Math.max(1, durationMs);
    this.transitionAge = 0;
  }

  endScreen(spec: EndScreenSpec): void {
    this.end = spec;
    this.endAge = 0;
    this.endValue = -1;
    this.endLastTick = Number.NEGATIVE_INFINITY;
    this.landed = false;
  }

  speed(intensity: number): void {
    if (Number.isFinite(intensity)) this.speedLevel = Math.max(this.speedLevel, intensity);
  }

  reset(): void {
    this.particles.clear();
    this.rings.clear();
    this.overlayParticles.clear();
    this.overlayRings.clear();
    this.texts.clear();
    this.camera.reset();
    this.flash.reset();
    this.tweens.clear();
    this.speedLevel = 0;
    this.end = null;
    this.countdownAge = Number.NaN;
    this.bannerAge = Number.NaN;
    this.transitionAge = Number.NaN;
  }

  private play(plan: JuicePlan): void {
    const { x, y } = plan;
    for (const burst of plan.bursts) this.particles.emit({ ...burst, x, y });
    if (plan.ring !== null) this.rings.spawn(x, y, plan.ring);
    for (const t of plan.texts) {
      this.texts.spawn(t.text, x, y + t.dy, { color: t.color, size: t.size, durationMs: t.durationMs, delayMs: t.delayMs, outline: this.palette.outline });
    }
    this.camera.addTrauma(plan.shake);
    this.camera.punch(plan.zoom, x, y);
    if (plan.flash !== null) this.flash.trigger(plan.flash.color, plan.flash.alpha);
    if (plan.banner !== null) this.banner(plan.banner.text, plan.banner.color);
    if (plan.sound !== null) this.sound?.play(plan.sound.name, { pitch: plan.sound.pitch, step: plan.sound.step });
    if (plan.haptic !== null) this.haptics?.play(plan.haptic, this.time);
  }

  private advanceCountdown(dt: number): void {
    if (Number.isNaN(this.countdownAge)) return;
    this.countdownAge += dt;
    const cue = countdownCue(this.countdownPrev, this.countdownAge);
    this.countdownPrev = this.countdownAge;
    if (cue === 3) {
      this.sound?.play("go");
      this.goCannons();
      this.flash.trigger(this.palette.flash, 0.25);
    } else if (cue >= 0) this.sound?.play("countdown");
    if (cue >= 0) this.haptics?.play("countdown", this.time);
    if (countdownAt(this.countdownAge).done) this.countdownAge = Number.NaN;
  }

  // Two confetti cannons from the lower corners, aimed up and inwards, so the burst frames "GO".
  private goCannons(): void {
    const y = LOGICAL_HEIGHT * 0.62;
    const colors = this.palette.confetti;
    this.overlayParticles.emit({ kind: "confetti", x: 0, y, count: 24, colors, speed: 760, angle: -Math.PI / 3, spread: 0.5 });
    this.overlayParticles.emit({ kind: "confetti", x: LOGICAL_WIDTH, y, count: 24, colors, speed: 760, angle: (-2 * Math.PI) / 3, spread: 0.5 });
  }

  private advanceEnd(dt: number): void {
    const spec = this.end;
    if (spec === null) return;
    const age = (this.endAge += dt);
    const value = countUpValue(spec.score, age - END_COUNT_DELAY_MS, END_COUNT_MS);
    if (value !== this.endValue && age - this.endLastTick >= TICK_GAP_MS && age < END_COUNT_END_MS) {
      this.sound?.play("tick", { pitch: 1 + 0.5 * Math.min(1, (age - END_COUNT_DELAY_MS) / END_COUNT_MS) });
      this.endLastTick = age;
    }
    this.endValue = value;
    if (this.landed || age < END_COUNT_END_MS) return;
    this.landed = true;
    const x = LOGICAL_WIDTH / 2;
    this.overlayRings.spawn(x, END_SCORE_Y, { radius: 92, color: this.palette.perfect, durationMs: 420, width: 7 });
    this.overlayParticles.emit({ kind: spec.won === true ? "confetti" : "spark", x, y: END_SCORE_Y, count: 24, colors: [this.palette.perfect, this.palette.spark] });
    this.sound?.play("good", { pitch: 1.5 });
    this.haptics?.play("success", this.time);
  }

  private renderOverlays(ctx: CanvasRenderingContext2D): void {
    const { width, height } = this.style;
    if (this.bannerAge >= BANNER_ENTER_MS + BANNER_HOLD_MS + BANNER_EXIT_MS) this.bannerAge = Number.NaN;
    if (!Number.isNaN(this.bannerAge)) drawBanner(ctx, this.bannerText, this.bannerColor, this.bannerAge, BANNER_HOLD_MS, this.style);
    if (!Number.isNaN(this.countdownAge)) drawCountdown(ctx, this.countdownAge, this.style);
    if (this.end !== null) drawEndScreen(ctx, this.end, this.endAge, this.style);
    this.overlayRings.draw(ctx);
    this.overlayParticles.draw(ctx);
    this.flash.draw(ctx, width, height);
    if (Number.isNaN(this.transitionAge)) return;
    const t = this.transitionAge / this.transitionMs;
    drawTransition(ctx, transitionCover(this.direction, t), this.style);
    if (t >= 1 && this.direction === "in") this.transitionAge = Number.NaN;
  }
}

export const createJuice = <S>(options: JuiceOptions<S> = {}): Juice<S> => new JuiceKit<S>(options);
