// Pass the Baton renderer: the relay round headquarters in the kit's cartoon style, driven
// by the engine's display frames. It only reads the state; the score never depends on it.

import { createTrail, type GameRenderer, type RenderFrame, type Trail } from "@baton/engine";
import { GOLD, clamp, screenScale } from "@baton/art";
import { drawCallout, drawFinalCard, drawInvite } from "./render-callouts";
import { drawCeoCam } from "./render-ceo";
import { createFeel, type FeelOptions } from "./render-feel";
import { drawHud, lastGrade, sinceResolution } from "./render-hud";
import type { CrowdMood } from "./render-crowd";
import { drawWorld, relayScene, type SceneCache, type SceneView } from "./render-scene";
import { FALL, landingPoint, stageAt, type Stage } from "./render-stage";
import { cameraDuring, HITSTOP, legsOf } from "./render-world";
import { passTheBatonGame as game, type PassState } from "./rules";
import { PASSES } from "./rules-content";
import { GRADE } from "./rules-scoring";

const ART = 3;
const TICKS_PER_MS = 60 / 1000;
/** After the last frame: the team celebrates, then the card comes in. */
const CARD_DELAY_MS = 900;
export const OUTRO_MS = 3200;
/** Hosted outro: the team celebrates or slumps, then the page shows the result. */
export const HOSTED_OUTRO_MS = 1300;
const PUSH_IN = 0.06;
const NO_STEPS: readonly never[] = Object.freeze([]);

export interface PassRendererOptions extends FeelOptions {
  /** The page around the game shows the start invitation and the result: no invite, no end card. */
  readonly hosted?: boolean;
}

/** The renderer with injectable feel channels (the bench mutes them and seeds the particles). */
// One relay decor for the page, shared by every renderer: the site's preview behind the start
// invitation paints the first stretch of decor, and the run that follows finds it ready.
const SHARED_SCENE: SceneCache = { scene: null, ratio: 0 };

export function createPassRenderer(options: PassRendererOptions = {}): GameRenderer<PassState> {
  const hosted = options.hosted === true;
  const outroMs = hosted ? HOSTED_OUTRO_MS : OUTRO_MS;
  const feel = createFeel(hosted ? { ...options, countUp: false } : options);
  const cache = SHARED_SCENE;
  const trail = createTrail(TRAIL_POINTS, TRAIL_MS);

  const paint = (ctx: CanvasRenderingContext2D, frame: RenderFrame<PassState>): void => {
    feel.update(frame);
    const state = frame.state;
    const over = game.isOver(state);
    const timeUp = over && state.pass < PASSES;
    const outroTicks = frame.finishedForMs * TICKS_PER_MS;
    const live = over ? state.tick : state.tick + frame.alpha;
    const T = timeUp ? state.tick : live + outroTicks;
    const t = (live + outroTicks) / 60;
    const stage = stageAt(state, T, live + outroTicks);
    const scene = relayScene(cache, screenScale(ctx) / ART);
    const since = sinceResolution(state, T);
    trail.push(stage.baton[0] / ART, stage.baton[1] / ART, frame.timeMs);
    const behind = trailPainter(trail, frame.timeMs, state.streak, stage.baton, t);
    feel.juice.render(
      ctx,
      () => drawScene(ctx, state, stage, t, scene, behind),
      () => drawOverlay(ctx, { state, stage, T, t, since, outroMs: frame.finishedForMs, over, timeUp, hosted }),
    );
  };

  return {
    outroMs,
    drawFrame: paint,
    draw: (ctx, state, tick) => paint(ctx, staticFrame(state, tick, outroMs)),
  };
}

export function createRenderer(): GameRenderer<PassState> {
  return createPassRenderer();
}

/** A frame for the plain draw() entry: no motion between ticks, an ended game fully shown. */
function staticFrame(state: PassState, tick: number, outroMs: number): RenderFrame<PassState> {
  const finished = game.isOver(state);
  return {
    state,
    previous: state,
    before: state,
    steps: NO_STEPS,
    inputs: NO_STEPS,
    tick,
    alpha: 0,
    timeMs: (tick * 1000) / 60,
    dtMs: 0,
    finished,
    finishedForMs: finished ? outroMs : 0,
  };
}

const zoneGlow = (stage: Stage): number => (stage.moment.phase === "run" && stage.inZone ? 1 : 0);

const IMPACT_R: Readonly<Record<number, number>> = { [GRADE.PERFECT]: 150, [GRADE.GOOD]: 115, [GRADE.EARLY]: 80, [GRADE.LATE]: 80 };
const IMPACT_TICKS = HITSTOP + 3;

/** The comic star behind both fists while the handoff freezes, popping in and out. */
function impactOf(state: PassState, stage: Stage): SceneView["impact"] {
  const m = stage.moment;
  const r = IMPACT_R[m.grade];
  const leg = legsOf(state)[m.leg];
  if (m.phase !== "after" || r === undefined || leg === undefined || m.u >= IMPACT_TICKS) return null;
  const k = m.u < 1.5 ? 0.6 + 0.4 * (m.u / 1.5) : 1 - 0.7 * ((m.u - 1.5) / (IMPACT_TICKS - 1.5));
  return { x: leg.line + m.error * leg.speed, y: stage.handY, r: r * Math.max(0.2, k) };
}

const TRAIL_POINTS = 18;
const TRAIL_MS = 320;
const HOT_STREAK = 3;

/**
 * Behind the runners: a speed ribbon trailing the baton, and on a hot streak a gold glow
 * round the baton that grows with the streak.
 */
function trailPainter(trail: Trail, nowMs: number, streak: number, baton: readonly [number, number], t: number): (ctx: CanvasRenderingContext2D, camera: number) => void {
  const hot = streak >= HOT_STREAK;
  const style = hot ? { color: GOLD.light, width: 7 + Math.min(10, streak) } : { color: "rgba(255,255,255,0.75)", width: 6 };
  return (ctx, camera) => {
    if (hot) {
      const heat = Math.min(1, streak / 10);
      const r = (110 + 70 * heat) * (1 + 0.06 * Math.sin(t * 9));
      const x = baton[0] - camera;
      const g = ctx.createRadialGradient(x, baton[1], 10, x, baton[1], r);
      g.addColorStop(0, `rgba(255,236,150,${0.55 + 0.3 * heat})`);
      g.addColorStop(1, "rgba(255,236,150,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, baton[1] - r, r * 2, r * 2);
    }
    ctx.save();
    ctx.scale(ART, ART);
    ctx.translate(-camera / ART, 0);
    trail.draw(ctx, nowMs, style);
    ctx.restore();
  };
}

/** A warm glow creeping in from the edges as the streak grows past five. */
function drawStreakGlow(ctx: CanvasRenderingContext2D, streak: number, t: number): void {
  if (streak < 5) return;
  const heat = Math.min(1, (streak - 4) / 8) * (0.85 + 0.15 * Math.sin(t * 4));
  const g = ctx.createRadialGradient(540, 1150, 420, 540, 1150, 1250);
  g.addColorStop(0, "rgba(255,214,110,0)");
  g.addColorStop(1, `rgba(255,190,80,${0.34 * heat})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1080, 1920);
}

/** The drop's landing, world-anchored so it stays put while the camera moves on. */
function clonkOf(state: PassState, stage: Stage): SceneView["clonk"] {
  const m = stage.moment;
  const leg = legsOf(state)[m.leg];
  if (m.phase !== "after" || m.grade !== GRADE.DROPPED || leg === undefined || m.u < FALL) return null;
  const [x, y] = landingPoint(leg);
  return { x, y, age: m.u - FALL };
}

/** How the stands feel: a burst of joy after a clean handoff, dismay after a drop. */
function crowdMood(state: PassState, since: number): CrowdMood {
  const grade = lastGrade(state);
  if (game.isOver(state)) return { cheer: state.pass >= PASSES ? 1 : 0, dismay: state.pass >= PASSES ? 0 : 1, streak: state.streak };
  const envelope = (span: number): number => (since < span ? Math.min(1, since / 4, (span - since) / 18) : 0);
  const cheer = grade === GRADE.PERFECT ? envelope(70) : grade === GRADE.GOOD ? 0.6 * envelope(50) : 0;
  const dismay = grade === GRADE.DROPPED ? envelope(70) : 0;
  return { cheer: Math.max(0, cheer), dismay: Math.max(0, dismay), streak: state.streak };
}

function drawScene(ctx: CanvasRenderingContext2D, state: PassState, stage: Stage, t: number, scene: ReturnType<typeof relayScene>, behind: SceneView["behind"]): void {
  ctx.save();
  ctx.scale(1 / ART, 1 / ART);
  const push = 1 + PUSH_IN * stage.tension * (stage.moment.phase === "run" ? 1 : 0);
  if (push > 1.0001) {
    const fx = stage.baton[0] - stage.camera + 80;
    const fy = stage.handY;
    ctx.translate(fx, fy);
    ctx.scale(push, push);
    ctx.translate(-fx, -fy);
  }
  const crowd = crowdMood(state, stage.moment.phase === "after" ? stage.moment.u : stage.moment.sincePrev);
  drawWorld(ctx, scene, { state, stage, t, zoneGlow: zoneGlow(stage), impact: impactOf(state, stage), crowd, clonk: clonkOf(state, stage), ...(behind ? { behind } : {}) });
  ctx.restore();
}

interface Overlay {
  readonly state: PassState;
  readonly stage: Stage;
  readonly T: number;
  readonly t: number;
  readonly since: number;
  readonly outroMs: number;
  readonly over: boolean;
  readonly timeUp: boolean;
  readonly hosted: boolean;
}

/** Screen x (art units) where the last handoff happened, frozen at the impact. */
function impactX(state: PassState): number {
  const index = state.pass - 1;
  const leg = legsOf(state)[index];
  if (leg === undefined) return 540;
  return leg.line + state.lastError * leg.speed - cameraDuring(leg, leg.approach + state.lastError);
}

function drawOverlay(ctx: CanvasRenderingContext2D, o: Overlay): void {
  ctx.save();
  ctx.scale(1 / ART, 1 / ART);
  drawStreakGlow(ctx, o.state.streak, o.t);
  drawHud(ctx, { state: o.state, T: o.T, t: o.t });
  drawCeoCam(ctx, { state: o.state, t: o.t, since: o.since, tension: o.stage.tension });
  if (lastGrade(o.state) !== GRADE.NONE) drawCallout(ctx, o.state, o.since, impactX(o.state));
  const first = o.state.lastResolvedAt < 0;
  const fade = first ? 1 : clamp(1 - o.since / 6, 0, 1);
  if (!o.hosted && !o.over && (first || o.state.pass === 1)) drawInvite(ctx, fade, o.t);
  if (!o.hosted && o.over && o.outroMs >= CARD_DELAY_MS) {
    drawFinalCard(ctx, { state: o.state, t: (o.outroMs - CARD_DELAY_MS) / 1000, timeUp: o.timeUp });
  }
  ctx.restore();
}
