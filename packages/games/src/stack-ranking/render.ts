import { defaultCanvasFactory, type CanvasFactory, type Ctx } from "@baton/art";
import {
  createJuice,
  sharedAudioBus,
  sharedHaptics,
  type GameRenderer,
  type HapticSink,
  type RenderFrame,
  type SoundSink,
} from "@baton/engine";
import { BoardLayer, boardStill, drawActive, drawDanger, drawFalling, drawFiling, drawLandingFlash } from "./render-board";
import { CeoActor, moodOf, type Mood } from "./render-ceo";
import { CARD_DELAY_FULL, CARD_DELAY_TIME, cabinetTip, drawClosedStamp, drawEndCard, drawSpill, PIVOT_X, PIVOT_Y } from "./render-end";
import { Feel } from "./render-feel";
import { drawCalendar, drawHints, drawHud, drawInvite, drawTray } from "./render-hud";
import { Layers } from "./render-layers";
import { ART } from "./render-layout";
import { boardGroups, stackHeight, type Group } from "./render-pieces";
import { paintCabinetShadow } from "./render-scene";
import { drawFiledStamp, drawQuarterBanner, drawRush } from "./render-stamp";
import { FLASH_MS, StackView } from "./render-track";
import { DURATION_TICKS, TICK_RATE, type StackState } from "./rules";
import { pieceBox } from "./rules-pieces";
import { ROWS } from "./rules-board";

export { filedLabel } from "./render-stamp";
export { formatClock } from "./render-hud";

const INVITE_MS = 6000;
const INVITE_FADE_MS = 280;
const TRAY_MS = 260;
const BEAT_MS = 520;
const POP_MS = 320;
const QUARTER_FLIP_MS = 420;
const SCORE_RATE = 0.012;
const TICK_MS = 1000 / TICK_RATE;
/** Time kept on screen after the last tick: the fall or the stamp, then the results card. */
export const OUTRO_MS = 4400;
/** Hosted outro: the cabinet falls or the drawer is stamped closed, then the page shows the result. */
export const HOSTED_OUTRO_MS = CARD_DELAY_FULL + 200;

export interface StackRendererOptions {
  /** null is silent; defaults to the page-wide audio bus. */
  readonly sound?: SoundSink | null;
  readonly haptics?: HapticSink | null;
  /** Display randomness for particles. */
  readonly random?: () => number;
  readonly reducedMotion?: boolean;
  /** Off-screen canvases for the cached layers; null paints everything every frame. */
  readonly factory?: CanvasFactory | null;
  /** The page around the game shows the start invitation and the result: no invite, no end card. */
  readonly hosted?: boolean;
}

export interface StackRenderer extends GameRenderer<StackState> {
  /** Advances every animation to the frame without painting. */
  observe(frame: RenderFrame<StackState>): void;
  /** Paints the frame last observed. */
  paint(ctx: CanvasRenderingContext2D, frame: RenderFrame<StackState>): void;
}

const canCache = (): boolean => typeof OffscreenCanvas === "function" || typeof document !== "undefined";

function lazy<T>(make: () => T): () => T {
  let made = false;
  let value: T;
  return () => {
    if (!made) {
      value = make();
      made = true;
    }
    return value;
  };
}

function artRatio(ctx: CanvasRenderingContext2D): number {
  const m = ctx.getTransform() as DOMMatrix | undefined;
  const k = m !== undefined && typeof m.a === "number" ? Math.hypot(m.a, m.b) : 1;
  return Number.isFinite(k) && k > 0 ? Math.round((k / ART) * 100) / 100 : 1;
}

export function createStackRenderer(o: StackRendererOptions = {}): StackRenderer {
  const hosted = o.hosted === true;
  const factory = o.factory === undefined ? (canCache() ? defaultCanvasFactory : null) : o.factory;
  const view = new StackView();
  const juice = createJuice<StackState>({
    onInput: null,
    sound: null,
    haptics: null,
    ...(o.random === undefined ? {} : { random: o.random }),
    ...(o.reducedMotion === undefined ? {} : { reducedMotion: o.reducedMotion }),
  });
  const feel = new Feel(juice, {
    sound: lazy(() => (o.sound === undefined ? sharedAudioBus() : o.sound)),
    haptics: lazy(() => (o.haptics === undefined ? sharedHaptics() : o.haptics)),
    countUp: !hosted,
  });
  const layers = new Layers(factory);
  const board = new BoardLayer(factory);
  const ceo = new CeoActor();
  let score = 0;
  let target = 0;
  let gainAt = -1e9;
  let trayAt = -1e9;
  let nextKind = -1;
  let cheerAt = -1e9;
  let cheerCount = 0;
  let beatAt = -1e9;
  let mood: Mood = "invite";
  let moodAt = 0;
  let groups: readonly Group[] = [];

  function observe(frame: RenderFrame<StackState>): void {
    const state = frame.state;
    const events = view.observe(frame);
    juice.advance(frame.dtMs);
    feel.react(events, view);
    feel.tick(view.now);
    for (const e of events) {
      if (e.type === "clear") {
        cheerAt = e.clear.at;
        cheerCount = e.clear.count;
      } else if (e.type === "second") beatAt = view.now;
      else if (e.type === "end" && e.kind === "full") groups = boardGroups(view.board, view.mats);
    }
    const settled = view.pending === null && (view.clear === null || view.now >= view.clear.at + FLASH_MS);
    if (settled && state.score !== target) {
      if (state.score > target) gainAt = view.now;
      target = state.score;
    }
    if (target > score) score = Math.min(target, score + Math.max(1, Math.ceil((target - score) * SCORE_RATE * Math.max(16, frame.dtMs))));
    else score = target;
    const next = state.queue[0] ?? -1;
    if (next !== nextKind) {
      trayAt = nextKind < 0 ? -1e9 : view.now;
      nextKind = next;
    }
  }

  function inviteFade(state: StackState): number {
    if (state.over || state.tick >= DURATION_TICKS) return 0;
    const since = Number.isNaN(view.firstInputAt) ? 0 : view.now - view.firstInputAt;
    const out = Math.max(0, 1 - since / INVITE_FADE_MS);
    const late = state.tick * TICK_MS > INVITE_MS ? Math.max(0, 1 - (state.tick * TICK_MS - INVITE_MS) / 400) : 1;
    return Math.min(out, late);
  }

  function scene(ctx: Ctx, state: StackState, alpha: number, ratio: number): void {
    const now = view.now;
    const ended = !Number.isNaN(view.endAt);
    const endAge = ended ? now - view.endAt : -1;
    const full = ended && view.endKind === "full";
    if (full) layers.drawRoom(ctx, ratio);
    else if (boardStill(view)) layers.drawSettled(ctx, view, board, ratio);
    else {
      layers.drawOffice(ctx, ratio);
      board.draw(ctx, view, ratio);
    }
    drawCalendar(ctx, view.quarter, (now - view.quarterAt) / QUARTER_FLIP_MS);
    drawTray(ctx, ended || state.over ? undefined : state.queue[0], (now - trayAt) / TRAY_MS);
    const invite = inviteFade(state);
    const secondsLeft = Math.ceil(Math.max(0, DURATION_TICKS - state.tick) / TICK_RATE);
    const m = moodOf({ now, inviting: invite > 0.5, height: stackHeight(view.board), secondsLeft, cheerAt, cheerCount, end: ended ? view.endKind : null, rows: state.rows });
    if (m !== mood) {
      mood = m;
      moodAt = now;
    }
    ceo.draw(ctx, mood, now, moodAt);
    if (full) {
      const tip = cabinetTip(endAge);
      ctx.save();
      ctx.translate(PIVOT_X + tip.dx, PIVOT_Y);
      ctx.rotate(tip.angle);
      ctx.translate(-PIVOT_X, -PIVOT_Y);
      if (tip.angle === 0) paintCabinetShadow(ctx);
      layers.drawCabinet(ctx, ratio);
      ctx.restore();
      drawSpill(ctx, groups, endAge);
    } else {
      drawDanger(ctx, stackHeight(view.board), now);
      drawFiling(ctx, view);
      drawLandingFlash(ctx, view);
      drawFalling(ctx, view);
      const fade = ended ? Math.max(0, 1 - endAge / 300) : 1;
      if (fade > 0) {
        ctx.save();
        ctx.globalAlpha = fade;
        drawActive(ctx, view, state, alpha);
        ctx.restore();
      }
    }
    const stampAge = view.clear !== null ? now - view.clear.at - FLASH_MS : state.lastClearTick >= 0 ? (state.tick - state.lastClearTick) * TICK_MS : -1;
    const stampCount = view.clear?.count ?? state.lastClearCount;
    const stampMask = view.clear?.mask ?? state.lastClearMask;
    if (!full) drawFiledStamp(ctx, stampCount, stampMask, stampAge, ROWS - stackHeight(view.board));
    drawQuarterBanner(ctx, view.quarter, now - view.quarterAt);
    if (ended && view.endKind === "time") drawClosedStamp(ctx, endAge);
    const p = state.piece;
    if (p !== null && state.pieces === 0 && !ended) {
      const box = pieceBox(p.kind);
      drawHints(ctx, view.visualX(state), view.visualY(state), box, box, view.used, now, 1);
    }
    if (!hosted) drawInvite(ctx, invite, now);
    if (!ended) drawRush(ctx, secondsLeft, Math.max(0, 1 - (now - beatAt) / BEAT_MS));
  }

  function hud(ctx: Ctx, state: StackState, ratio: number): void {
    const now = view.now;
    layers.drawBand(ctx, ratio);
    const beat = Math.max(0, 1 - (now - beatAt) / BEAT_MS);
    drawHud(ctx, { score, pop: Math.max(0, 1 - (now - gainAt) / POP_MS), rows: state.rows, tick: state.tick, beat });
    if (Number.isNaN(view.endAt) || hosted) return;
    const delay = view.endKind === "full" ? CARD_DELAY_FULL : CARD_DELAY_TIME;
    drawEndCard(ctx, { kind: view.endKind, score: state.score, rows: state.rows, pieces: state.pieces, best: Math.max(view.bestFiling, state.lastClearCount), quarter: view.quarter }, now - view.endAt - delay);
  }

  function paint(ctx: CanvasRenderingContext2D, frame: RenderFrame<StackState>): void {
    const ratio = factory === null ? 1 : artRatio(ctx);
    const state = frame.state;
    juice.render(
      ctx,
      () => {
        ctx.save();
        ctx.scale(1 / ART, 1 / ART);
        scene(ctx, state, frame.alpha, ratio);
        ctx.restore();
      },
      () => {
        ctx.save();
        ctx.scale(1 / ART, 1 / ART);
        hud(ctx, state, ratio);
        ctx.restore();
      },
    );
  }

  return {
    outroMs: hosted ? HOSTED_OUTRO_MS : OUTRO_MS,
    observe,
    paint,
    drawFrame(ctx, frame) {
      observe(frame);
      paint(ctx, frame);
    },
    draw(ctx, state, tick) {
      const frame: RenderFrame<StackState> = {
        state,
        previous: state,
        before: state,
        steps: [],
        inputs: [],
        tick,
        alpha: 0,
        timeMs: view.now,
        dtMs: 0,
        finished: false,
        finishedForMs: 0,
      };
      observe(frame);
      if (!Number.isNaN(view.endAt)) view.endAt = view.now - 60_000;
      score = state.score;
      paint(ctx, frame);
    },
  };
}
