// Helicopter Money, one frame. State is in game logic units (360x640), drawn at x3.

import { SCALE, W, H, CEIL, FLOOR, BACK_FLOOR } from "./world.js";
import { ellipse } from "./draw-kit.js";
import { drawDuct, drawDuctFrame } from "./duct.js";
import { drawPartition, drawPartitionShadow } from "./partition.js";
import { drawCeo, POSES } from "./ceo.js";
import { bill, speedLines, coin } from "./effects.js";
import { drawHud, drawPopup, drawProgress } from "./hud.js";

const WALL_WIDTH = 52;
const CEO_SCALE = 1.05;
/** Figure units between the torso origin and the hitbox centre (head and torso meet there). */
const HITBOX_OFFSET = 50;

/**
 * @typedef {Object} FrameState
 * @property {number} t  seconds, drives flutter and rotor
 * @property {number} scroll  world scroll in logic px
 * @property {{ x: number, gapCenter: number, opening: number }[]} walls  logic px
 * @property {{ x: number, y: number, pose: "fly" | "boost" | "crash" }} player
 * @property {{ x: number, y: number, a: number, flip: number, front?: boolean }[]} bills
 * @property {{ x: number, y: number, a: number }[]} coins
 * @property {{ score: number, passes: number, total: number, timeLeft: number, timeTotal: number }} hud
 * @property {null | { x: number, y: number, text: string, sub: string, age: number }} popup
 */

/** @type {FrameState} */
export const STYLE_FRAME = {
  t: 0,
  scroll: 0,
  walls: [
    { x: -16, gapCenter: 400, opening: 176 },
    { x: 200, gapCenter: 296, opening: 168 },
  ],
  player: { x: 100, y: 305, pose: "fly" },
  bills: [
    { x: 46, y: 352, a: 0.5, flip: 0.9 },
    { x: 68, y: 322, a: -0.4, flip: 0.45 },
    { x: 30, y: 300, a: 0.9, flip: -0.7 },
    { x: 84, y: 372, a: -0.15, flip: 1 },
    { x: 138, y: 356, a: 0.3, flip: -0.35, front: true },
  ],
  coins: [
    { x: 58, y: 288, a: 0.6 },
    { x: 112, y: 388, a: -0.5 },
    { x: 20, y: 372, a: 0.2 },
  ],
  hud: { score: 120, passes: 8, total: 48, timeLeft: 61, timeTotal: 90 },
  popup: { x: 92, y: 420, text: "+15", sub: "CENTERED", age: 0.12 },
};

/** @typedef {{ backdrop: { key: string, canvas: HTMLCanvasElement | OffscreenCanvas } | null, overlay: { key: string, canvas: HTMLCanvasElement | OffscreenCanvas } | null }} LayerCache */

/** @returns {LayerCache} */
export function createLayerCache() {
  return { backdrop: null, overlay: null };
}

function layer(key, paint) {
  const canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
  paint(canvas.getContext("2d"));
  return { key, canvas };
}

/** Duct, wall decor, floor props. In game this becomes two tiled strips (wall at 0.9x, floor at 1x). */
function paintBackdrop(ctx, s) {
  drawDuct(ctx, { scroll: s.scroll * SCALE, t: s.t });
}

/** Vignette, building bands, HUD and progress: they change only when a number changes. */
function paintOverlay(ctx, s) {
  const v = ctx.createRadialGradient(W / 2, (CEIL + FLOOR) / 2, W * 0.45, W / 2, (CEIL + FLOOR) / 2, H * 0.62);
  v.addColorStop(0, "rgba(10,28,21,0)");
  v.addColorStop(1, "rgba(10,28,21,0.22)");
  ctx.fillStyle = v;
  ctx.fillRect(0, CEIL, W, FLOOR - CEIL);
  drawDuctFrame(ctx);
  drawHud(ctx, s.hud);
  drawProgress(ctx, s.hud.passes, s.hud.total, (FLOOR + H) / 2 + 6);
}

/** Everything that moves every frame. */
function paintLive(ctx, s) {
  const px = (v) => v * SCALE;
  const walls = s.walls.map((w, i) => ({
    x: px(w.x),
    w: px(WALL_WIDTH),
    gapTop: px(w.gapCenter - w.opening / 2),
    gapBottom: px(w.gapCenter + w.opening / 2),
    decor: i,
    label: s.hud.passes + i,
  }));
  walls.forEach((w) => drawPartitionShadow(ctx, w));

  const cx = px(s.player.x);
  const cy = px(s.player.y);
  const lift = Math.min(1, (FLOOR - cy) / (FLOOR - CEIL));
  ctx.fillStyle = `rgba(120,86,40,${0.28 - lift * 0.12})`;
  ctx.fill(ellipse(cx + 10, (BACK_FLOOR + FLOOR) / 2, 70 + 40 * (1 - lift), 14));

  const spot = ctx.createRadialGradient(cx + 30, cy - 40, 20, cx + 30, cy - 40, 380);
  spot.addColorStop(0, "rgba(255,251,238,0.95)");
  spot.addColorStop(1, "rgba(255,251,238,0)");
  ctx.fillStyle = spot;
  ctx.fillRect(cx - 360, cy - 420, 780, 760);
  ctx.save();
  ctx.translate(cx + 64, cy + 58);
  ctx.rotate(0.1);
  ctx.fillStyle = "rgba(120,86,40,0.1)";
  ctx.fill(ellipse(-8, -50, 78, 66));
  ctx.fill(ellipse(-4, 34, 62, 58));
  ctx.fill(ellipse(-30, -190, 150, 26));
  ctx.restore();

  walls.forEach((w) => drawPartition(ctx, w));
  for (const b of s.bills) if (!b.front) bill(ctx, px(b.x), px(b.y), b.a, b.flip);
  for (const c of s.coins) coin(ctx, px(c.x), px(c.y), c.a);
  speedLines(ctx, cx - 60, cy, s.t);
  drawCeo(ctx, { x: cx, y: cy + HITBOX_OFFSET * CEO_SCALE, scale: CEO_SCALE, pose: POSES[s.player.pose](s.t) });
  for (const b of s.bills) if (b.front) bill(ctx, px(b.x), px(b.y), b.a, b.flip, 1.1);
  if (s.popup) drawPopup(ctx, { ...s.popup, x: px(s.popup.x), y: px(s.popup.y) });
}

/**
 * Draws one frame. With a cache, the backdrop and overlay are painted once and blitted.
 * @param {CanvasRenderingContext2D} ctx
 * @param {FrameState} s
 * @param {LayerCache} [cache]
 */
export function drawScene(ctx, s, cache) {
  ctx.clearRect(0, 0, W, H);
  if (!cache) {
    paintBackdrop(ctx, s);
    paintLive(ctx, s);
    paintOverlay(ctx, s);
    return;
  }
  const backKey = String(s.scroll);
  if (cache.backdrop?.key !== backKey) cache.backdrop = layer(backKey, (c) => paintBackdrop(c, s));
  const h = s.hud;
  const overKey = `${h.score}|${h.passes}|${h.total}|${h.timeLeft}`;
  if (cache.overlay?.key !== overKey) cache.overlay = layer(overKey, (c) => paintOverlay(c, s));
  ctx.drawImage(cache.backdrop.canvas, 0, 0);
  paintLive(ctx, s);
  ctx.drawImage(cache.overlay.canvas, 0, 0);
}
