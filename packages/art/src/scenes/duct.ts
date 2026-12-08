// Helicopter Money's air duct as a scene: cached parallax bands (back wall at 0.9x,
// floor clutter at 1x, foreground pipes at 1.25x), live perspective strips, a cached frame.

import { BRAND, GOLD, INK, PANEL, ROOM, STEEL } from "../palette";
import { hash01 } from "../geom";
import { capsule, ellipse, inked, roundRect, shaded, type Ctx } from "../kit";
import { drawCoin, drawDustBunny, drawFolder, drawMug, drawPaperBall, drawPlant, drawStickyNote } from "../props";
import { blitStatic, createStrip, itemsInRange, paintStatic, type CacheOptions, type StaticLayer, type StripLayer } from "./cache";
import { DUCT, ductBack } from "./duct-geometry";
import { paintDuctWall } from "./duct-wall";

const { W, H, CEIL, FLOOR, BACK_CEIL, BACK_FLOOR } = DUCT;
const FLOOR_MID = (BACK_FLOOR + FLOOR) / 2;
const NEAR = 1.25;

function paintFloorClutter(ctx: Ctx, x0: number, x1: number): void {
  for (const i of itemsInRange(x0, x1, 230)) {
    const h = hash01(i * 11 + 5);
    const x = i * 230 + 60 + hash01(i * 3) * 110;
    const y = FLOOR_MID - 6;
    if (h < 0.14) drawPlant(ctx, { x, y: y + 18, scale: 0.85 });
    else if (h < 0.26) drawMug(ctx, { x, y: y + 2, scale: 0.8, text: hash01(i) > 0.5 ? "CEO MODE" : "PASS IT" });
    else if (h < 0.42) {
      drawCoin(ctx, { x, y: y + 18, spin: 0.35, scale: 0.9 });
      drawCoin(ctx, { x: x + 34, y: y + 26, spin: -0.25, scale: 0.9 });
    } else if (h < 0.52) drawPaperBall(ctx, { x, y: y + 12 });
    else if (h < 0.62) drawDustBunny(ctx, { x, y: y - 2, look: hash01(i * 5) > 0.5 ? 1 : -1, scale: 0.9 });
    else if (h < 0.7) drawFolder(ctx, { x, y: y + 10, scale: 0.55, angle: -0.08 });
    else if (h < 0.78) drawStickyNote(ctx, { x, y: y + 20, scale: 0.6, angle: 0.3, color: "mint", mark: "lines" });
  }
}

function paintForeground(ctx: Ctx, x0: number, x1: number, top: boolean): void {
  for (const i of itemsInRange(x0, x1, 1500, 0)) {
    const h = hash01(i * 29 + 7);
    if (h < 0.45) continue;
    const x = i * 1500 + 300 + hash01(i) * 700;
    const fromTop = h > 0.72;
    if (fromTop !== top) continue;
    const y0 = fromTop ? CEIL - 40 : FLOOR + 40;
    const y1 = fromTop ? CEIL + 150 : FLOOR - 140;
    shaded(ctx, capsule(x, y0, x, y1, 30), { ramp: { base: "#2c5446", shade: "#1f4134", deep: "#16332a", light: "#3f7260" }, shade: [10, 0], deep: [4, 0], light: [-6, 0] }, 9, 0);
    shaded(ctx, capsule(x, y1, x + 120, y1, 30), { ramp: { base: "#2c5446", shade: "#1f4134", deep: "#16332a", light: "#3f7260" }, shade: [0, fromTop ? 10 : -10], light: [0, fromTop ? -6 : 6] }, 9, 0);
    inked(ctx, roundRect(x - 40, (y0 + y1) / 2 - 12, 80, 24, 8), STEEL.shade, 6);
    inked(ctx, roundRect(x + 100, y1 - 40, 24, 80, 8), STEEL.shade, 6);
  }
}

function paintFrame(ctx: Ctx): void {
  const v = ctx.createRadialGradient(W / 2, (CEIL + FLOOR) / 2, W * 0.42, W / 2, (CEIL + FLOOR) / 2, H * 0.62);
  v.addColorStop(0, "rgba(10,28,21,0)");
  v.addColorStop(1, "rgba(10,28,21,0.22)");
  ctx.fillStyle = v;
  ctx.fillRect(0, CEIL, W, FLOOR - CEIL);
  for (const [x, w] of [[120, 150], [520, 90]] as const) {
    const p = new Path2D();
    p.moveTo(x, BACK_CEIL);
    p.lineTo(x + w, BACK_CEIL);
    p.lineTo(x + w + 900, BACK_FLOOR);
    p.lineTo(x + 900, BACK_FLOOR);
    p.closePath();
    const g = ctx.createLinearGradient(0, BACK_CEIL, 0, BACK_FLOOR);
    g.addColorStop(0, "rgba(255,255,255,0.22)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fill(p);
  }
  ctx.fillStyle = ROOM.band;
  ctx.fillRect(0, 0, W, CEIL);
  ctx.fillRect(0, FLOOR, W, H - FLOOR);
  ctx.save();
  ctx.strokeStyle = ROOM.bandPattern;
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  for (const [y0, y1] of [[0, CEIL], [FLOOR, H]] as const) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y0, W, y1 - y0);
    ctx.clip();
    for (let x = -200; x < W + 200; x += 46) {
      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x + (y1 - y0), y0);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  for (const y of [CEIL, FLOOR]) {
    const lip = new Path2D();
    lip.rect(-10, y - 9, W + 20, 18);
    inked(ctx, lip, ROOM.lip, 6);
    for (let x = 30; x < W; x += 90) {
      ctx.fillStyle = ROOM.rivet;
      ctx.fill(ellipse(x, y, 4.5, 4.5));
    }
  }
}

/** Ceiling and floor strips with seams converging to the vanishing point. Live, cheap. */
function strips(ctx: Ctx, scroll: number): void {
  const cg = ctx.createLinearGradient(0, CEIL, 0, BACK_CEIL);
  cg.addColorStop(0, ROOM.ceilingDeep);
  cg.addColorStop(1, ROOM.ceiling);
  ctx.fillStyle = cg;
  ctx.fillRect(0, CEIL, W, BACK_CEIL - CEIL);
  const fg = ctx.createLinearGradient(0, BACK_FLOOR, 0, FLOOR);
  fg.addColorStop(0, ROOM.floor);
  fg.addColorStop(1, ROOM.floorFront);
  ctx.fillStyle = fg;
  ctx.fillRect(0, BACK_FLOOR, W, FLOOR - BACK_FLOOR);
  const off = -(((scroll % 200) + 200) % 200);
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(10,28,21,0.16)";
  ctx.beginPath();
  for (let x = off - 400; x < W + 400; x += 200) {
    const [bxTop, byTop] = ductBack(x, CEIL);
    const [bxBot, byBot] = ductBack(x, FLOOR);
    ctx.moveTo(x, CEIL);
    ctx.lineTo(bxTop, byTop);
    ctx.moveTo(x, FLOOR);
    ctx.lineTo(bxBot, byBot);
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(10,28,21,0.25)";
  ctx.beginPath();
  ctx.moveTo(0, BACK_CEIL);
  ctx.lineTo(W, BACK_CEIL);
  ctx.moveTo(0, BACK_FLOOR);
  ctx.lineTo(W, BACK_FLOOR);
  ctx.stroke();
}

/** A lost badge swinging from the cables, so the wall is never quite still. */
function swingingBadge(ctx: Ctx, scroll: number, t: number): void {
  const period = 2400;
  const wx = Math.floor((scroll * DUCT.DEPTH + 800) / period) * period + 1300;
  const x = wx - scroll * DUCT.DEPTH;
  if (x < -100 || x > W + 100) return;
  const y0 = BACK_CEIL + 46;
  const sway = Math.sin(t * 3);
  ctx.strokeStyle = BRAND.green;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x - 14, y0);
  ctx.lineTo(x + sway * 6, y0 + 30);
  ctx.lineTo(x + 14, y0 + 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(x + sway * 6, y0 + 30);
  ctx.rotate(sway * 0.15);
  inked(ctx, roundRect(-26, 0, 52, 66, 7), "#ffffff", 5);
  ctx.fillStyle = PANEL.base;
  ctx.fillRect(-23, 3, 46, 14);
  ctx.fillStyle = GOLD.base;
  ctx.fill(ellipse(0, 36, 12, 12));
  ctx.fillStyle = INK;
  ctx.fillRect(-14, 54, 28, 4);
  ctx.restore();
}

export interface DuctScene {
  /** Everything behind the partitions and the player. `scroll` is in art units. */
  drawBack(ctx: Ctx, scroll: number, t: number): void;
  /** Foreground pipes, vignette, building bands: draw after the player, before the HUD. */
  drawFront(ctx: Ctx, scroll: number): void;
}

export function createDuctScene(o: CacheOptions): DuctScene {
  // The decor ahead is painted a slice per frame before it scrolls in: no frame pays for a whole segment.
  const wall: StripLayer = createStrip({ ...o, y: BACK_CEIL, height: BACK_FLOOR - BACK_CEIL, segment: 540, slices: 6, paint: paintDuctWall });
  const clutter: StripLayer = createStrip({ ...o, y: BACK_FLOOR - 170, height: FLOOR - BACK_FLOOR + 190, segment: 540, slices: 6, paint: paintFloorClutter });
  const nearTop: StripLayer = createStrip({ ...o, y: CEIL - 80, height: 320, segment: 1080, keep: 3, slices: 6, paint: (c, a, b) => paintForeground(c, a, b, true) });
  const nearLow: StripLayer = createStrip({ ...o, y: FLOOR - 220, height: 300, segment: 1080, keep: 3, slices: 6, paint: (c, a, b) => paintForeground(c, a, b, false) });
  let frame: StaticLayer | null = null;
  return {
    drawBack(ctx, scroll, t) {
      wall.draw(ctx, scroll * DUCT.DEPTH, W);
      strips(ctx, scroll);
      swingingBadge(ctx, scroll, t);
      clutter.draw(ctx, scroll, W);
    },
    drawFront(ctx, scroll) {
      nearTop.draw(ctx, scroll * NEAR, W);
      nearLow.draw(ctx, scroll * NEAR, W);
      frame ??= paintStatic(o, 0, 0, W, H, paintFrame);
      blitStatic(ctx, frame);
    },
  };
}
