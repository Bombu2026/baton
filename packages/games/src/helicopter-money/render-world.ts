// The duct in art units (1080x1920): parallax decor from the art kit, the partitions with their
// coins, the CEO, the falling money and the foreground. One painter per renderer; its layer
// caches follow the device pixel ratio.

import {
  createDuctScene,
  DUCT,
  GOLD,
  INK,
  STEEL,
  drawArrowSign,
  ellipse,
  inked,
  label,
  shaded,
  drawCoin,
  drawImpact,
  drawPaperPlane,
  drawPartition,
  drawPartitionShadow,
  hash01,
  roundRect,
  type CanvasFactory,
  type Ctx,
  type DuctScene,
} from "@baton/art";
import { WALL_WIDTH } from "./rules-world";
import { drawCeoShadow, drawHeliCeo, drawSpeedStreaks, drawThrownBaton, type CeoLook, type ThrownBaton } from "./render-ceo";
import type { WallView } from "./render-view";

export const ART = 3;
const CEIL_ART = 192;
const FLOOR_ART = 1776;
const PLANE_CYCLE_S = 11;
const PLANE_CROSS_S = 5;
const COIN_SPACING = 54;
/** Cream veil over the back wall: the decor recedes, the partitions and the CEO come forward. */
const VEIL = "rgba(251,242,223,0.3)";

export interface Impact {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export interface WorldInput {
  /** World scroll, art units. */
  readonly scroll: number;
  /** Display clock, seconds. */
  readonly t: number;
  readonly walls: readonly WallView[];
  /** The wall whose gap is the current target, or -1. */
  readonly target: number;
  readonly ceo: CeoLook | null;
  /** 0..1 boost of the wind streaks, or null for none. */
  readonly streaks: number | null;
  readonly effects: { drawWorld(ctx: Ctx): void };
  readonly impact: Impact | null;
  readonly thrown: ThrownBaton | null;
  /** Centre of the Boardroom sign after the last partition, art units, or null when off screen. */
  readonly exit: number | null;
  /** The partition just cleared and how bright its bumpers still glint, 0..1. */
  readonly glint: { readonly index: number; readonly k: number } | null;
}

/** Where the coins of a gap sit, art units. */
export function coinSpots(wall: WallView): readonly (readonly [number, number])[] {
  const mid = (wall.left + WALL_WIDTH / 2) * ART;
  const y = wall.center * ART;
  return [[mid - COIN_SPACING, y], [mid, y], [mid + COIN_SPACING, y]];
}

function drawSweetSpot(ctx: Ctx, wall: WallView, t: number): void {
  const x0 = wall.left * ART - 18;
  const w = WALL_WIDTH * ART + 36;
  const y = wall.center * ART;
  const pulse = 0.7 + 0.3 * Math.sin(t * 6);
  const g = ctx.createLinearGradient(0, y - 44, 0, y + 44);
  g.addColorStop(0, "rgba(255,224,130,0)");
  g.addColorStop(0.5, `rgba(255,214,110,${0.5 * pulse})`);
  g.addColorStop(1, "rgba(255,224,130,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x0, y - 44, w, 88);
}

function drawGapCoins(ctx: Ctx, wall: WallView, t: number): void {
  coinSpots(wall).forEach(([x, y], i) => {
    const bob = Math.sin(t * 4 + i * 1.3 + wall.index) * 5;
    drawCoin(ctx, { x, y: y + bob, spin: Math.cos(t * 5 + i * 0.9 + wall.index * 2), scale: 0.95 });
  });
}

// A white glint over both bumpers of the gap just cleared.
function drawGlint(ctx: Ctx, wall: WallView, k: number): void {
  const half = wall.opening / 2;
  const x = wall.left * ART - 12;
  const w = WALL_WIDTH * ART + 24;
  ctx.save();
  ctx.globalAlpha *= 0.6 * k;
  ctx.fillStyle = "#ffffff";
  for (const y of [(wall.center - half) * ART, (wall.center + half) * ART]) ctx.fill(roundRect(x, y - 18, w, 36, 18));
  ctx.restore();
}

const WALL_PANEL = 300;
const MURAL_Y = 941;
const HATCH_RAMP = { base: "#f1e3c2", shade: "#e0cda4", deep: "#cdb88a", light: "#fffaf0" } as const;

// The art kit paints a giant faded baton on some duct panels. Flying past it, the CEO would carry a
// second, bigger baton behind his own, so a maintenance door is bolted over it, in the wall's style.
// Same rule as the kit's decorate(): a panel holds a mural when hash01(i * 97 + 4) is in [0.14, 0.24).
function coverMurals(ctx: Ctx, scroll: number): void {
  const left = scroll * DUCT.DEPTH;
  const first = Math.floor(left / WALL_PANEL) - 1;
  const last = Math.floor((left + 1080) / WALL_PANEL) + 1;
  for (let i = first; i <= last; i++) {
    const tall = hash01(i * 97 + 4);
    if (tall < 0.14 || tall >= 0.24) continue;
    drawTallHatch(ctx, i * WALL_PANEL - left + WALL_PANEL / 2, MURAL_Y);
  }
}

function drawTallHatch(ctx: Ctx, cx: number, cy: number): void {
  const w = 250;
  const h = 430;
  const x = cx - w / 2;
  const y = cy - h / 2;
  shaded(ctx, roundRect(x, y, w, h, 18), { ramp: HATCH_RAMP, shade: [6, 8], light: [3, 4] }, 6, 0);
  ctx.strokeStyle = "rgba(205,184,138,0.9)";
  ctx.lineWidth = 4;
  ctx.stroke(roundRect(x + 18, y + 18, w - 36, h - 80, 10));
  ctx.save();
  ctx.clip(roundRect(x + 14, y + h - 44, w - 28, 26, 5));
  for (let k = -2; k < 16; k++) {
    ctx.fillStyle = k % 2 ? GOLD.base : INK;
    ctx.beginPath();
    ctx.moveTo(x + k * 22, y + h - 18);
    ctx.lineTo(x + k * 22 + 22, y + h - 18);
    ctx.lineTo(x + k * 22 + 48, y + h - 44);
    ctx.lineTo(x + k * 22 + 26, y + h - 44);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  inked(ctx, roundRect(x + w - 62, cy - 34, 30, 68, 8), STEEL.base, 4);
  for (const [sx, sy] of [[x + 16, y + 16], [x + w - 16, y + 16], [x + 16, y + h - 60], [x + w - 16, y + h - 60]] as const) inked(ctx, ellipse(sx, sy, 5, 5), STEEL.shade, 2);
  label(ctx, "STAFF ONLY", cx - 12, y + 70, { size: 22, color: "#b49a68", tracking: 2 });
}

// The end of the duct: a sign hung from the ceiling after the last partition.
function drawExitSign(ctx: Ctx, x: number, t: number): void {
  const scale = 1.5;
  const w = 286 * scale;
  const top = 470 + Math.sin(t * 2) * 6;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  for (const dx of [-w * 0.32, w * 0.32]) {
    ctx.beginPath();
    ctx.moveTo(x + dx, CEIL_ART);
    ctx.lineTo(x + dx, top + 6);
    ctx.stroke();
  }
  ctx.restore();
  drawArrowSign(ctx, { x: x - w / 2, y: top, scale, lines: ["BOARDROOM", "THIS WAY"], dir: 1 });
}

function drawPlane(ctx: Ctx, t: number): void {
  const cycle = Math.floor(t / PLANE_CYCLE_S);
  const k = (t - cycle * PLANE_CYCLE_S) / PLANE_CROSS_S;
  if (k < 0 || k > 1) return;
  const x = 1200 - k * 1500;
  const y = 430 + hash01(cycle * 7 + 1) * 260 + Math.sin(k * 9) * 18;
  drawPaperPlane(ctx, { x, y, scale: 0.85, angle: Math.cos(k * 9) * 0.08, trail: 140 });
}

// One duct per pixel ratio for the page, shared by the renderers that use the default canvases:
// the site's preview behind the start invitation paints the first stretch of duct, and the run
// that follows finds it ready instead of painting it all on its first frame.
const SHARED_SCENES = new Map<number, DuctScene>();
const MAX_SHARED_SCENES = 2;

function sharedScene(r: number): DuctScene {
  const known = SHARED_SCENES.get(r);
  if (known !== undefined) return known;
  const scene = createDuctScene({ pixelRatio: r });
  SHARED_SCENES.set(r, scene);
  const oldest = SHARED_SCENES.keys().next().value;
  if (SHARED_SCENES.size > MAX_SHARED_SCENES && oldest !== undefined) SHARED_SCENES.delete(oldest);
  return scene;
}

export class WorldPainter {
  private scene: DuctScene | null = null;
  private ratio = 0;

  constructor(private readonly factory: CanvasFactory | undefined) {}

  /** Device pixels per art unit; the caches are repainted when it changes. */
  prepare(pixelRatio: number): void {
    const r = Math.max(0.1, Math.round(pixelRatio * 20) / 20);
    if (this.scene !== null && Math.abs(r - this.ratio) < 0.01) return;
    this.ratio = r;
    this.scene = this.factory === undefined ? sharedScene(r) : createDuctScene({ pixelRatio: r, factory: this.factory });
  }

  draw(ctx: Ctx, w: WorldInput): void {
    if (this.scene === null) this.prepare(1);
    const scene = this.scene!;
    scene.drawBack(ctx, w.scroll, w.t);
    coverMurals(ctx, w.scroll);
    ctx.fillStyle = VEIL;
    ctx.fillRect(0, CEIL_ART, 1080, FLOOR_ART - CEIL_ART);
    drawPlane(ctx, w.t);
    for (const wall of w.walls) drawPartitionShadow(ctx, this.spec(wall));
    for (const wall of w.walls) {
      drawPartition(ctx, this.spec(wall));
      if (w.glint !== null && w.glint.index === wall.index) drawGlint(ctx, wall, w.glint.k);
      if (!wall.coins) continue;
      if (wall.index === w.target) drawSweetSpot(ctx, wall, w.t);
      drawGapCoins(ctx, wall, w.t);
    }
    if (w.exit !== null) drawExitSign(ctx, w.exit, w.t);
    const ceo = w.ceo;
    if (ceo !== null) drawCeoShadow(ctx, ceo.x, ceo.y, FLOOR_ART);
    if (ceo !== null && w.streaks !== null) drawSpeedStreaks(ctx, ceo.x, ceo.y, w.t, w.streaks);
    if (w.impact !== null) drawImpact(ctx, w.impact.x, w.impact.y, w.impact.r);
    w.effects.drawWorld(ctx);
    if (w.thrown !== null) drawThrownBaton(ctx, w.thrown);
    if (ceo !== null) drawHeliCeo(ctx, ceo);
    scene.drawFront(ctx, w.scroll);
  }

  private spec(wall: WallView): { x: number; w: number; gapTop: number; gapBottom: number; index: number } {
    const half = wall.opening / 2;
    return { x: wall.left * ART, w: WALL_WIDTH * ART, gapTop: (wall.center - half) * ART, gapBottom: (wall.center + half) * ART, index: wall.index + 8 };
  }
}
