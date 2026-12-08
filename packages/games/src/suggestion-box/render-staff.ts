// Colleagues behind their partitions. They type, follow the baton with their eyes, cheer a
// clean throw, wince at the rim and hold their heads at a miss. Art units.

import {
  EMPLOYEES,
  blinkAt,
  defaultCanvasFactory,
  drawEmployee,
  lerpStaffPose,
  staffPose,
  type CanvasFactory,
  type CeoExpression,
  type Ctx,
  type EmployeeLook,
  type LayerCanvas,
  type StaffPose,
} from "@baton/art";
import { OUTCOME_CLEAN, OUTCOME_MISS, OUTCOME_RIM, OUTCOME_TIMEOUT } from "./rules-physics";
import { PHASE_FLIGHT, PHASE_OVER, PHASE_RESULT, type SuggestionState } from "./rules";
import { CUBICLES, HORIZON_Y, PARTITION_Y } from "./render-room";
import { phaseAge } from "./view";

const A = 3;
const STAFF_SCALE = 0.8;
const GROUND_Y = PARTITION_Y + 96;
const DOWN = Math.PI / 2;

interface Mate {
  readonly look: EmployeeLook;
  readonly x: number;
  readonly seed: number;
  /** How eagerly this colleague reacts, 0..1. */
  readonly zeal: number;
}

const MATES: readonly Mate[] = EMPLOYEES.map((look, i) => {
  const cubicle = CUBICLES[i] ?? [0, 0];
  return { look, x: cubicle[0] + cubicle[1] * (i % 2 ? 0.36 : 0.62), seed: i * 1.7 + 0.4, zeal: [1, 0.7, 0.9, 0.55][i] ?? 0.7 };
});

/** Typing at the desk: shoulders bob, forearms reach forward. */
function typing(t: number, seed: number): StaffPose {
  const base = staffPose("idle", t + seed);
  const tap = Math.sin(t * 13 + seed * 5);
  return {
    ...base,
    near: { upper: DOWN - 0.25, lower: -0.15 + tap * 0.08, hand: "fist" },
    far: { upper: DOWN - 0.35, lower: -0.3 - tap * 0.08, hand: "fist" },
    lift: Math.max(0, tap) * 1.5,
    headTilt: 0.12 + Math.sin(t * 0.7 + seed) * 0.05,
    hold: null,
  };
}

/** Up on tiptoe, head turned to the flying baton. */
function watching(t: number, seed: number, tension: number): StaffPose {
  const base = staffPose("wait", t + seed);
  return { ...base, lookBack: false, lift: -6 - tension * 14, headTilt: -0.1 - tension * 0.1, hold: null, near: { upper: DOWN + 0.1, lower: DOWN - 1.9, hand: "fist" }, far: { upper: DOWN - 0.1, lower: DOWN - 2, hand: "fist" } };
}

interface Act {
  readonly pose: StaffPose;
  readonly expression: CeoExpression;
}

function reacting(state: SuggestionState, age: number, mate: Mate, t: number): Act {
  const outcome = state.shot.outcome;
  const delay = (1 - mate.zeal) * 0.12;
  const k = Math.max(0, age - delay);
  if (outcome === OUTCOME_CLEAN) {
    const cheer = staffPose("cheer", k * (0.9 + mate.zeal * 0.3));
    return { pose: { ...cheer, hold: null, lift: cheer.lift - 18 * mate.zeal }, expression: "delighted" };
  }
  if (outcome === OUTCOME_RIM) {
    const flinch = k < 0.22;
    const clap = staffPose("cheer", k * 0.6);
    return flinch ? { pose: { ...watching(t, mate.seed, 1), headTilt: 0.2 }, expression: "surprised" } : { pose: { ...clap, hold: null, lift: clap.lift * 0.4 }, expression: "delighted" };
  }
  if (outcome === OUTCOME_MISS || outcome === OUTCOME_TIMEOUT) {
    const drop = staffPose("drop", k);
    return { pose: { ...drop, dropped: false, hold: null }, expression: k < 0.3 ? "surprised" : "vexed" };
  }
  return { pose: typing(t, mate.seed), expression: "neutral" };
}

function actFor(state: SuggestionState, alpha: number, mate: Mate, t: number, batonX: number | null): Act {
  const age = phaseAge(state, alpha);
  if (state.phase === PHASE_FLIGHT) {
    const tension = Math.min(1, age / 0.9);
    const watch = watching(t, mate.seed, tension);
    const from = typing(t, mate.seed);
    return { pose: lerpStaffPose(from, watch, Math.min(1, age / 0.18)), expression: tension > 0.6 && batonX !== null && Math.abs(batonX - mate.x) < 200 ? "surprised" : "focused" };
  }
  if (state.phase === PHASE_RESULT) {
    const act = reacting(state, age, mate, t);
    const settle = Math.max(0, (age - 0.55) / 0.15);
    return settle > 0 ? { pose: lerpStaffPose(act.pose, typing(t, mate.seed), Math.min(1, settle)), expression: act.expression } : act;
  }
  if (state.phase === PHASE_OVER) {
    const good = state.tally.score >= 40;
    return good ? { pose: { ...staffPose("cheer", t + mate.seed), hold: null }, expression: "delighted" } : { pose: typing(t, mate.seed), expression: "neutral" };
  }
  return { pose: typing(t, mate.seed), expression: "neutral" };
}

const MARGIN = 70;
const LAYER_TOP = PARTITION_Y - 330;
const LAYER_H = HORIZON_Y - LAYER_TOP;

export const MATE_COUNT = MATES.length;

/** Rectangle, in art units, that colleague `i` may draw into. */
export function mateRect(i: number): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
  const [x, w] = CUBICLES[i] ?? [0, 0];
  return { x: x - MARGIN, y: LAYER_TOP, w: w + MARGIN * 2, h: LAYER_H };
}

/** Draws colleague `i`, clipped to the space of its cubicle. */
export function drawMate(ctx: Ctx, i: number, state: SuggestionState, alpha: number, t: number, focusX: number, batonX: number | null): void {
  const mate = MATES[i];
  if (mate === undefined) return;
  const act = actFor(state, alpha, mate, t, batonX === null ? null : batonX * A);
  const lookAt = batonX === null ? focusX * A : batonX * A;
  const facing: 1 | -1 = lookAt >= mate.x ? 1 : -1;
  const r = mateRect(i);
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  drawEmployee(ctx, { x: mate.x, y: GROUND_Y, scale: STAFF_SCALE, look: mate.look, pose: act.pose, expression: act.expression, blink: blinkAt(t, i + 7), facing, baton: false });
  ctx.restore();
}

export interface StaffLayer {
  /** Repaints half of the colleagues this frame (all of them when `now`), then blits every one. */
  draw(ctx: Ctx, pixelRatio: number, paint: (c: Ctx, i: number) => void, now: boolean): void;
}

interface MateCanvas {
  readonly canvas: LayerCanvas;
  readonly ctx: Ctx | null;
}

/**
 * Background colleagues animate "on twos", a classic cartoon economy: each one repaints every
 * other frame, half of them per frame, so the cost stays flat.
 */
export function createStaffLayer(factory: CanvasFactory = defaultCanvasFactory): StaffLayer {
  let layers: MateCanvas[] = [];
  let ratio = 0;
  let frame = 0;
  return {
    draw(ctx, pixelRatio, paint, now) {
      if (layers.length === 0 || Math.abs(pixelRatio - ratio) > 1e-3) {
        ratio = pixelRatio;
        layers = Array.from({ length: MATE_COUNT }, (_, i) => {
          const r = mateRect(i);
          const canvas = factory(Math.max(1, Math.ceil(r.w * ratio)), Math.max(1, Math.ceil(r.h * ratio)));
          return { canvas, ctx: canvas.getContext("2d") as Ctx | null };
        });
        now = true;
      }
      layers.forEach((layer, i) => {
        const r = mateRect(i);
        if (layer.ctx !== null && (now || (frame + i) % 2 === 0)) {
          layer.ctx.setTransform(1, 0, 0, 1, 0, 0);
          layer.ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
          layer.ctx.setTransform(ratio, 0, 0, ratio, -r.x * ratio, -r.y * ratio);
          paint(layer.ctx, i);
        }
        ctx.drawImage(layer.canvas, r.x, r.y, r.w, r.h);
      });
      frame++;
    },
  };
}
