// Helicopter Money renderer. Live play goes through drawFrame: interpolated between ticks, with
// the juice kit for particles, camera, flash, sound and touch. draw() paints any state on its own
// (tests, previews). Both only read the state.

import { LOGICAL_WIDTH, sharedAudioBus, sharedHaptics, type GameRenderer, type HapticSink, type RenderFrame, type SoundSink } from "@baton/engine";
import type { CanvasFactory, CeoExpression, Ctx } from "@baton/art";
import { FLIGHT_TICKS, MARK_PENDING, PHASE_CRASHED, PHASE_FLYING, timeLeftTicks, type HeliState } from "./rules";
import { FIRST_WALL_X, FP, PLAYER_X, SCROLL_SPEED, WALL_COUNT, WALL_SPACING, WALL_WIDTH } from "./rules-world";
import { CARD_AT_CRASH_MS, CARD_AT_TIME_UP_MS, Director, type Outro } from "./render-director";
import { drawEndCard } from "./render-card";
import { crashCeo, endCardOf, thrownBaton, timeUpCeo } from "./render-outro";
import { calloutAbove, calloutY, drawBands, drawBottomHud, drawHurryTag, drawInvite, drawPassCallout, drawStreak, drawTopHud } from "./render-hud";
import { HURRY_SECONDS } from "./render-events";
import { ART, WorldPainter, type Impact } from "./render-world";
import type { CeoLook } from "./render-ceo";
import { contactOf, isOver, secondsLeft, ticksToCrash, viewOf, wasCentered, wallsInView, type View } from "./render-view";

export const OUTRO_MS = 3300;
/** Hosted outro: the crash lands or the CEO leaves for the boardroom, then the page takes over. */
export const HOSTED_OUTRO_MS = 1500;
const INVITE_Y = 1390;
const IMPACT_MS = 300;
const GLINT_TICKS = 16;
/** World x of the Boardroom sign, logical pixels: just after the last partition. */
const EXIT_X = FIRST_WALL_X + (WALL_COUNT - 1) * WALL_SPACING + WALL_WIDTH + 170;

export interface HeliRendererOptions {
  /** Defaults to the page-wide audio bus; null is silent. */
  readonly sound?: SoundSink | null;
  /** Defaults to the page-wide haptics; null turns them off. */
  readonly haptics?: HapticSink | null;
  /** Display randomness only. Defaults to Math.random. */
  readonly random?: () => number;
  readonly reducedMotion?: boolean;
  readonly factory?: CanvasFactory;
  /** The page around the game shows the start invitation and the result: no invite, no end card. */
  readonly hosted?: boolean;
}

export interface HeliRenderer extends GameRenderer<HeliState> {
  /** Advances the display effects by one frame and plays the feedback of its ticks. */
  update(frame: RenderFrame<HeliState>): void;
  /** Paints the frame without advancing anything. */
  paint(ctx: CanvasRenderingContext2D, frame: RenderFrame<HeliState>): void;
  readonly outroMs: number;
}

interface CeoPlace {
  readonly look: CeoLook;
  readonly shown: boolean;
}

const clamp01 = (k: number): number => Math.max(0, Math.min(1, k));

function pixelRatioOf(ctx: CanvasRenderingContext2D): number {
  const m = typeof ctx.getTransform === "function" ? ctx.getTransform() : undefined;
  if (m === undefined || m === null || !Number.isFinite(m.a)) return 1;
  return Math.hypot(m.a, m.b) / ART;
}

function expressionOf(s: HeliState, v: View): CeoExpression {
  if (v.sputter > 0) return "surprised";
  if (v.tapAge > 5 && ticksToCrash(s, 9) !== null) return "surprised";
  if (v.passAge < 45 && wasCentered(s)) return "delighted";
  if (v.tapAge < 9) return "focused";
  return "neutral";
}

function hoverOffset(v: View, t: number): number {
  const bob = Math.sin(t * 2.6) * 12 * (v.ready ? 1 : clamp01(1 - v.flight / 12));
  const wobble = v.sputter * (Math.sin(t * 31) * 7 + 10);
  return bob + wobble;
}

function flightCeo(s: HeliState, v: View, t: number, rotorAngle: number, rotorBlur: number): CeoLook {
  return {
    x: PLAYER_X * ART,
    y: v.y * ART + hoverOffset(v, t),
    t,
    tapAge: v.tapAge,
    vy: v.ready ? 0 : v.vy,
    expression: expressionOf(s, v),
    rotorAngle,
    rotorBlur,
    mode: "fly",
  };
}

class HeliRendererImpl implements HeliRenderer {
  readonly outroMs: number;
  private director: Director | null = null;
  private readonly world: WorldPainter;
  private readonly o: HeliRendererOptions;
  private readonly hosted: boolean;

  constructor(o: HeliRendererOptions) {
    this.o = o;
    this.hosted = o.hosted === true;
    this.outroMs = this.hosted ? HOSTED_OUTRO_MS : OUTRO_MS;
    this.world = new WorldPainter(o.factory);
  }

  draw(ctx: CanvasRenderingContext2D, state: HeliState, tick: number): void {
    const over = isOver(state);
    this.compose(ctx, {
      state,
      previous: state,
      before: state,
      steps: [],
      inputs: [],
      tick,
      alpha: 0,
      timeMs: (state.tick * 1000) / 60,
      dtMs: 0,
      finished: over,
      finishedForMs: over ? this.outroMs : 0,
    }, null);
  }

  drawFrame(ctx: CanvasRenderingContext2D, frame: RenderFrame<HeliState>): void {
    this.update(frame);
    this.paint(ctx, frame);
  }

  update(frame: RenderFrame<HeliState>): void {
    const d = (this.director ??= this.createDirector(frame.state));
    const v = viewOf(frame.previous, frame.state, frame.alpha);
    d.update(frame, v.sputter);
  }

  paint(ctx: CanvasRenderingContext2D, frame: RenderFrame<HeliState>): void {
    this.compose(ctx, frame, this.director);
  }

  private createDirector(state: HeliState): Director {
    const d = new Director({
      sound: this.o.sound === undefined ? sharedAudioBus() : this.o.sound,
      haptics: this.o.haptics === undefined ? sharedHaptics() : this.o.haptics,
      random: this.o.random ?? Math.random,
      reducedMotion: this.o.reducedMotion,
      countUp: !this.hosted,
    });
    d.shownScore = state.score;
    d.shownProgress = state.passes;
    return d;
  }

  private compose(ctx: CanvasRenderingContext2D, frame: RenderFrame<HeliState>, d: Director | null): void {
    this.world.prepare(pixelRatioOf(ctx));
    const s = frame.state;
    const v = viewOf(frame.previous, s, frame.alpha);
    const t = (d === null ? frame.timeMs : d.now) / 1000;
    const outro: Outro | null = d?.outro ?? (isOver(s) ? { kind: s.phase === PHASE_CRASHED ? "crash" : "timeup", contact: s.phase === PHASE_CRASHED ? contactOf(frame.previous, s) : null, y: s.y / FP } : null);
    const ms = isOver(s) ? frame.finishedForMs : 0;
    const ceo = this.placeCeo(s, v, t, outro, ms, d);
    const thrown = outro?.kind === "crash" && outro.contact !== null ? thrownBaton(outro.contact, outro.y, ms, d?.rotorAngle ?? 0) : null;
    const exitX = (EXIT_X - (v.flight * SCROLL_SPEED) / FP) * ART;
    const exit = exitX > -400 && exitX < 1500 ? exitX : null;
    const glint = v.passAge < GLINT_TICKS && s.nextWall > 0 ? { index: s.nextWall - 1, k: 1 - v.passAge / GLINT_TICKS } : null;
    const walls = wallsInView(s, v.flight, LOGICAL_WIDTH);
    const target = s.centerMark === MARK_PENDING ? s.nextWall : s.nextWall + 1;
    const impact: Impact | null =
      outro?.kind === "crash" && outro.contact !== null && ms < IMPACT_MS ? { x: outro.contact.x * ART, y: outro.contact.y * ART, r: 120 - 50 * (ms / IMPACT_MS) } : null;
    const streaks = s.phase === PHASE_FLYING ? clamp01(1 - v.tapAge / 20) : outro?.kind === "timeup" && ms > 450 ? 1 : null;
    const scene = (): void => {
      ctx.save();
      ctx.scale(1 / ART, 1 / ART);
      this.world.draw(ctx as Ctx, { scroll: v.scroll * ART, t, walls, target, ceo: ceo.shown ? ceo.look : null, streaks, effects: d?.fx ?? EMPTY_FX, impact, thrown, glint, exit });
      if (isOver(s)) {
        ctx.restore();
        return;
      }
      this.drawCallout(ctx, s, v, ceo.look.y, d);
      ctx.restore();
    };
    const hud = (): void => {
      ctx.save();
      ctx.scale(1 / ART, 1 / ART);
      drawBands(ctx);
      this.drawHud(ctx, s, v, t, d);
      if (d !== null) d.fx.drawFlyers(ctx);
      if (outro !== null && !this.hosted) {
        const cardAt = outro.kind === "timeup" ? CARD_AT_TIME_UP_MS : CARD_AT_CRASH_MS;
        if (ms > cardAt) drawEndCard(ctx, endCardOf(s), (ms - cardAt) / 1000);
      }
      ctx.restore();
    };
    if (d === null) {
      scene();
      hud();
      return;
    }
    const rush = Math.max(d.launchRush, streaks === 1 && outro?.kind === "timeup" ? 0.5 : 0);
    if (rush > 0) d.juice.speed(rush);
    d.juice.render(ctx, scene, hud);
  }

  private placeCeo(s: HeliState, v: View, t: number, outro: Outro | null, ms: number, d: Director | null): CeoPlace {
    const angle = d?.rotorAngle ?? t * 13;
    const blur = d?.rotorBlur ?? 0.5;
    if (outro?.kind === "crash" && outro.contact !== null) return { look: crashCeo(outro.contact, outro.y, ms, t), shown: true };
    if (outro?.kind === "timeup") return { look: timeUpCeo(flightCeo(s, v, t, angle, blur), v, ms, t), shown: ms < 1400 };
    return { look: flightCeo(s, v, t, angle, blur), shown: true };
  }

  // The callout follows the CEO up and down, on the side picked when it appeared, and drifts back.
  private drawCallout(ctx: CanvasRenderingContext2D, s: HeliState, v: View, ceoY: number, d: Director | null): void {
    const c = d?.callout ?? null;
    if (d !== null) {
      if (c === null) return;
      const age = (d.now - c.at) / 1000;
      if (age > 1.1) return;
      drawPassCallout(ctx, PLAYER_X * ART - 30 - age * 60, calloutY(ceoY, c.above), c.centered, age);
      return;
    }
    if (v.passAge > 60) return;
    const age = v.passAge / 60;
    drawPassCallout(ctx, PLAYER_X * ART - 30 - age * 60, calloutY(ceoY, calloutAbove(ceoY)), wasCentered(s), age);
  }

  private drawHud(ctx: CanvasRenderingContext2D, s: HeliState, v: View, t: number, d: Director | null): void {
    const seconds = secondsLeft(s);
    const flying = s.phase === PHASE_FLYING;
    const hurry = flying && seconds <= HURRY_SECONDS;
    const left = timeLeftTicks(s);
    const sinceSecond = (60 - (left % 60)) % 60;
    const passPop = v.passAge < 14 ? 1 - v.passAge / 14 : 0;
    drawTopHud(ctx, {
      passes: s.passes,
      score: d === null ? s.score : Math.round(d.shownScore),
      seconds,
      frac: left / FLIGHT_TICKS,
      hurry,
      scorePop: Math.min(1, Math.max(passPop, d?.scoreKick ?? 0)),
      passPop,
      timePop: hurry ? clamp01(1 - sinceSecond / 15) : 0,
    });
    drawBottomHud(ctx, d === null ? s.passes : d.shownProgress);
    if (hurry) drawHurryTag(ctx, seconds, clamp01(1 - sinceSecond / 15));
    if (d !== null && d.streak >= 2 && !isOver(s)) drawStreak(ctx, d.streak, t, (d.now - d.streakAt) / 1000);
    const invite = v.ready ? 1 : d === null || Number.isNaN(d.launchAt) ? 0 : clamp01(1 - (d.now - d.launchAt) / 220);
    if (!this.hosted) drawInvite(ctx, t, invite, INVITE_Y);
  }
}

const EMPTY_FX = { drawWorld: (): void => undefined } as const;

export function createHeliRenderer(options: HeliRendererOptions = {}): HeliRenderer {
  return new HeliRendererImpl(options);
}
