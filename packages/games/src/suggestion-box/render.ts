// Suggestion Box renderer. Layers, back to front: the room, the vent and the air, the colleagues,
// the cubicle fronts, the lift and the box, the baton, the CEO, the foreground; then the words,
// the HUD and the cards. Art is drawn in art units (ctx.scale(1/3)) inside the 360 x 640 frame.

import type { GameRenderer, RenderFrame } from "@baton/engine";
import { CORAL, drawBaton, drawBatonLying, drawFloatingText, drawImpact, inkText, type CanvasFactory, type Ctx } from "@baton/art";
import { createAimChannel, type AimChannel } from "./aim";
import { createFeel, type Feel, type FeelOptions } from "./feel";
import { drawAim, drawFlightShadow, drawFlyingBaton } from "./render-baton";
import { drawBatonInBox, drawBox, drawBoxHalo, drawLift, drawTargetHint } from "./render-box";
import { ceoFrame, ceoPlace, drawCeoFrame } from "./render-ceo";
import { drawClockWarning, drawEndCard, drawHud, drawInvite } from "./render-hud";
import { createRoom, drawForeground, type Room } from "./render-room";
import { createStaffLayer, drawMate, type StaffLayer } from "./render-staff";
import { drawFlyers, drawStreaks, drawVent } from "./render-wind";
import { OUTCOME_TIMEOUT, POWER_MAX } from "./rules-physics";
import { PHASE_AIM, PHASE_FLIGHT, PHASE_OVER, PHASE_RESULT, type SuggestionState } from "./rules";
import { batonView, boxPlace, CEO_SCALE, FAR_LEN, LX, LY, NEAR_LEN, phaseAge, type BatonView, type BoxPlace } from "./view";

const A = 3;
const OUTRO_MS = 5200;
/** Hosted outro: the last throw has landed, the CEO reacts, then the page shows the result. */
const HOSTED_OUTRO_MS = 1200;
const FRAME_MS = 1000 / 60;

export interface RendererOptions extends FeelOptions {
  /** Off-screen canvases for the static layers; OffscreenCanvas by default. */
  readonly factory?: CanvasFactory;
  /** The page around the game shows the start invitation and the result: no invite, no end card. */
  readonly hosted?: boolean;
}

export interface SuggestionRenderer extends GameRenderer<SuggestionState> {
  readonly feel: Feel;
}

/** Device pixels per art unit, read from the transform the host set up. */
function pixelRatio(ctx: CanvasRenderingContext2D): number {
  const m = ctx.getTransform?.();
  const k = m === undefined ? 1 : Math.hypot(m.a, m.b);
  return Number.isFinite(k) && k > 0 ? k / A : 1 / A;
}

interface Scene {
  readonly state: SuggestionState;
  readonly alpha: number;
  readonly box: BoxPlace;
  readonly baton: BatonView;
  readonly t: number;
  readonly ratio: number;
  /** The phase moved this frame: background layers repaint at once. */
  readonly phaseChanged: boolean;
}

function drawDroppedBaton(ctx: Ctx, state: SuggestionState, alpha: number, facing: 1 | -1): void {
  if (state.phase !== PHASE_RESULT || state.shot.outcome !== OUTCOME_TIMEOUT) return;
  const age = phaseAge(state, alpha);
  const x = LX + facing * age * 40;
  const y = LY + 10 + 420 * age * age;
  drawBaton(ctx, { x: x * A, y: y * A, angle: Math.PI / 2 + facing * age * 9, length: NEAR_LEN * A, pivot: "center", line: 9 });
}

function drawWorld(ctx: Ctx, s: Scene, room: Room, staff: StaffLayer, feel: Feel, aim: ReturnType<AimChannel["read"]>): void {
  const { state, box, baton, t } = s;
  room.back(ctx, s.ratio);
  drawVent(ctx, box.wind, t);
  drawStreaks(ctx, box.wind, t, "back");
  const flyingX = baton.mode === "flying" ? baton.x : null;
  staff.draw(ctx, s.ratio, (c, i) => drawMate(c, i, state, s.alpha, t, box.x, flyingX), s.phaseChanged);
  room.front(ctx, s.ratio);
  const aiming = state.phase === PHASE_AIM;
  drawBoxHalo(ctx, box, aiming ? 0.5 + 0.5 * Math.sin(t * 3) : 0);
  for (const f of feel.fallen) drawBatonLying(ctx, { x: f.x * A, y: f.y * A, length: FAR_LEN * A, facing: f.facing, line: 6 });
  drawLift(ctx, box, box.x / 9);
  drawBox(ctx, box, feel.jiggle, t);
  if (aiming) drawTargetHint(ctx, box, t, box.moving > 0 ? 0 : Math.min(1, phaseAge(state, s.alpha) / 0.3));
  if (baton.clipBelow !== null) drawBatonInBox(ctx, baton);
  drawFlyers(ctx, box.wind, t);
  if (baton.mode === "bouncing" || baton.mode === "lying") drawFlyingBaton(ctx, baton);
  drawFlightShadow(ctx, baton);
  const ceo = ceoFrame(state, s.alpha, aim, t);
  drawCeoFrame(ctx, ceo, t, box.wind, state.phase === PHASE_FLIGHT ? phaseAge(state, s.alpha) : null, aim === null ? 0 : aim.power / POWER_MAX);
  drawDroppedBaton(ctx, state, s.alpha, ceo.place.facing);
  feel.trail.draw(ctx);
  if (baton.mode === "flying" && baton.clipBelow === null) drawFlyingBaton(ctx, baton);
  if (aim !== null) drawAim(ctx, aim, t);
  drawForeground(ctx, t, box.wind);
  drawStreaks(ctx, box.wind, t, "front");
}

function drawPow(ctx: Ctx, word: string, x: number, y: number, age: number): void {
  const pop = age < 0.12 ? 0.4 + 0.6 * (age / 0.12) * (1.3 - 0.3 * (age / 0.12)) : 1;
  const fade = age > 0.35 ? Math.max(0, 1 - (age - 0.35) / 0.25) : 1;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(x * A, y * A);
  ctx.rotate(-0.14);
  ctx.scale(pop, pop);
  drawImpact(ctx, 0, 0, 62);
  inkText(ctx, { text: word, x: 0, y: 12, size: 36, fill: CORAL.base, line: 8, tracking: 1 });
  ctx.restore();
}

function drawOverlay(ctx: Ctx, s: Scene, feel: Feel, endAge: number, hosted: boolean): void {
  const now = feel.now;
  for (const p of feel.pows) drawPow(ctx, p.word, p.x, p.y, (now - p.bornMs) / 1000);
  for (const f of feel.texts) {
    drawFloatingText(ctx, { x: f.x * A, y: f.y * A, text: f.text, ...(f.sub === undefined ? {} : { sub: f.sub }), age: (now - f.bornMs) / 1000, life: f.life, tone: f.tone, size: f.size, burst: f.burst });
  }
  drawClockWarning(ctx, s.state, s.t);
  drawHud(ctx, s.state, { scorePop: feel.scorePop, t: s.t });
  if (hosted) return;
  if (s.state.phase === PHASE_AIM && s.state.throwIndex === 0) {
    const place = ceoPlace(s.box.x >= LX ? 1 : -1);
    drawInvite(ctx, s.t, feel.inviteFade, { x: place.x + place.facing * 10 * CEO_SCALE, y: place.y - 165 * CEO_SCALE }, place.facing);
  }
  if (s.state.phase === PHASE_OVER) {
    const { tally } = s.state;
    drawEndCard(ctx, { score: tally.score, cleans: tally.cleans, rims: tally.rims, misses: tally.misses, bestStreak: feel.bestStreak }, endAge);
  }
}

export function createRenderer(channel: AimChannel = createAimChannel(), o: RendererOptions = {}): SuggestionRenderer {
  const feel = createFeel(o);
  const hosted = o.hosted === true;
  const room = createRoom(o.factory);
  const staff = createStaffLayer(o.factory);
  let last: SuggestionState | null = null;
  let clockMs = 0;
  const drawFrame = (ctx: CanvasRenderingContext2D, frame: RenderFrame<SuggestionState>): void => {
    const { state } = frame;
    const alpha = state.phase === PHASE_OVER ? 0 : frame.alpha;
    const aim = state.phase === PHASE_AIM ? channel.read() : null;
    const box = boxPlace(state, alpha);
    const baton = batonView(state, alpha, box);
    feel.update(frame, aim, baton, box);
    const phaseChanged = last === null || last.phase !== state.phase;
    last = state;
    const scene: Scene = { state, alpha, box, baton, t: feel.now / 1000, ratio: pixelRatio(ctx), phaseChanged };
    const endAge = frame.finished ? frame.finishedForMs / 1000 : phaseAge(state, 0);
    const art = (paint: (c: Ctx) => void) => (): void => {
      ctx.save();
      ctx.scale(1 / A, 1 / A);
      paint(ctx);
      ctx.restore();
    };
    feel.juice.render(ctx, art((c) => drawWorld(c, scene, room, staff, feel, aim)), art((c) => drawOverlay(c, scene, feel, endAge, hosted)));
  };
  return {
    feel,
    outroMs: hosted ? HOSTED_OUTRO_MS : OUTRO_MS,
    drawFrame,
    draw(ctx, state, tick) {
      const before = last ?? state;
      clockMs += FRAME_MS;
      drawFrame(ctx, {
        state,
        previous: before,
        before,
        steps: before === state ? [] : [state],
        inputs: [],
        tick,
        alpha: 0,
        timeMs: clockMs,
        dtMs: FRAME_MS,
        finished: false,
        finishedForMs: 0,
      });
    },
  };
}
