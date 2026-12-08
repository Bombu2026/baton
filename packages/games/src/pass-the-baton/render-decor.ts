// The relay track round headquarters, forked from the kit's relay scene for this game: the
// HQ wears a gold $BATON coin instead of a rooftop baton (the relay baton is the only baton on
// screen), and the bleachers are painted live so the crowd can react. Planes: sky (static),
// clouds (0.06x), skyline (0.18x), campus (0.5x), track (1x), grass in front (1.35x).

import {
  CORAL,
  FRAME,
  GOLD,
  GRASS,
  INK,
  LEAF,
  PANEL,
  STEEL,
  TRACK,
  WOOD,
  blitStatic,
  capsule,
  createStrip,
  ellipse,
  hash01,
  inked,
  inkText,
  itemsInRange,
  label,
  paintStatic,
  roundRect,
  shaded,
  smoothClosed,
  tone,
  type CacheOptions,
  type Ctx,
  type StaticLayer,
} from "@baton/art";
import { drawCrowds, type CrowdMood } from "./render-crowd";

const W = 1080;
const H = 1920;
export const CAMPUS_PARALLAX = 0.5;

function paintSky(ctx: Ctx, groundY: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, groundY);
  g.addColorStop(0, "#9ed8ee");
  g.addColorStop(0.55, "#cdebf0");
  g.addColorStop(1, "#fff1d2");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, groundY);
  const sun = ctx.createRadialGradient(820, 420, 20, 820, 420, 520);
  sun.addColorStop(0, "rgba(255,246,206,0.95)");
  sun.addColorStop(0.25, "rgba(255,236,170,0.45)");
  sun.addColorStop(1, "rgba(255,236,170,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, groundY);
  ctx.fillStyle = "#fff8de";
  ctx.fill(ellipse(820, 420, 70, 70));
}

function cloud(ctx: Ctx, x: number, y: number, s: number): void {
  const pts: [number, number][] = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r = i % 2 === 0 ? 1 : 0.82;
    pts.push([x + Math.cos(a) * 120 * s * r, y + Math.min(0.2, Math.sin(a)) * 50 * s * r]);
  }
  const p = smoothClosed(pts);
  ctx.strokeStyle = "rgba(120,170,190,0.55)";
  ctx.lineWidth = 6;
  ctx.stroke(p);
  ctx.fillStyle = "#ffffff";
  ctx.fill(p);
  ctx.fillStyle = "rgba(190,225,238,0.7)";
  ctx.fill(ellipse(x + 10 * s, y + 6 * s, 96 * s, 10 * s));
}

function blimp(ctx: Ctx, x: number, y: number): void {
  shaded(ctx, ellipse(x, y, 150, 56), { ramp: { base: "#f4f9f5", shade: "#d9e8df", deep: "#bcd3c6", light: "#ffffff" }, shade: [0, 14], deep: [0, 5], light: [0, 8] }, 7, 0);
  ctx.save();
  ctx.clip(ellipse(x, y, 150, 56));
  ctx.fillStyle = PANEL.base;
  ctx.fillRect(x - 150, y - 8, 300, 22);
  ctx.restore();
  label(ctx, "PASS THE BATON", x, y + 10, { size: 17, color: "#ffffff", tracking: 2 });
  const fin = new Path2D();
  fin.moveTo(x - 130, y - 20);
  fin.lineTo(x - 180, y - 60);
  fin.lineTo(x - 168, y);
  fin.lineTo(x - 180, y + 50);
  fin.lineTo(x - 130, y + 22);
  fin.closePath();
  inked(ctx, fin, PANEL.light, 5);
  inked(ctx, roundRect(x - 30, y + 52, 60, 20, 6), GOLD.base, 5);
}

function paintClouds(ctx: Ctx, x0: number, x1: number): void {
  for (const i of itemsInRange(x0, x1, 700)) {
    const h = hash01(i * 13 + 2);
    cloud(ctx, i * 700 + 200 + h * 300, 180 + h * 260, 0.6 + hash01(i * 7) * 0.6);
  }
  for (const i of itemsInRange(x0, x1, 2800)) blimp(ctx, i * 2800 + 900, 380);
}

function tower(ctx: Ctx, x: number, base: number, w: number, h: number, k: number): void {
  const body = roundRect(x, base - h, w, h + 4, 4);
  ctx.fillStyle = k > 0.5 ? "#d9eee3" : "#e6f2ea";
  ctx.fill(body);
  ctx.strokeStyle = "#9ccab6";
  ctx.lineWidth = 4;
  ctx.stroke(body);
  ctx.fillStyle = "#c2e2d3";
  for (let y = base - h + 24; y < base - 20; y += 34) for (let wx = x + 14; wx < x + w - 18; wx += 28) ctx.fillRect(wx, y, 14, 18);
}

/** Headquarters: a classical front, a tower crowned with the gold $BATON coin. */
function headquarters(ctx: Ctx, x: number, base: number): void {
  const cx = x + 260;
  tower(ctx, cx - 110, base - 120, 220, 560, 0.8);
  shaded(ctx, capsule(cx, base - 680, cx, base - 760, 6), tone(STEEL, 3), 5, 0);
  inked(ctx, ellipse(cx, base - 790, 52, 52), GOLD.base, 7);
  inked(ctx, ellipse(cx, base - 790, 36, 36), GOLD.shade, 0);
  inkText(ctx, { text: "B", x: cx, y: base - 774, size: 46, fill: GOLD.light, line: 0 });
  const front = roundRect(x, base - 220, 520, 224, 6);
  ctx.fillStyle = "#f4f9f5";
  ctx.fill(front);
  ctx.strokeStyle = "#8fc2ab";
  ctx.lineWidth = 5;
  ctx.stroke(front);
  const roof = new Path2D();
  roof.moveTo(x - 20, base - 220);
  roof.lineTo(cx, base - 330);
  roof.lineTo(x + 540, base - 220);
  roof.closePath();
  ctx.fillStyle = "#e9f4ee";
  ctx.fill(roof);
  ctx.stroke(roof);
  ctx.fillStyle = PANEL.light;
  ctx.fillRect(x + 60, base - 214, 400, 34);
  label(ctx, "BATON CORPORATION", cx, base - 189, { size: 22, color: "#ffffff", tracking: 3 });
  ctx.fillStyle = "#d7ebe1";
  for (let c = 0; c < 7; c++) ctx.fillRect(x + 40 + c * 70, base - 170, 22, 170);
  ctx.fillStyle = "#8fd1ab";
  ctx.fillRect(x - 10, base - 6, 540, 10);
}

function paintSkyline(ctx: Ctx, x0: number, x1: number, base: number): void {
  for (const i of itemsInRange(x0, x1, 160)) {
    if (((i % 15) + 15) % 15 === 7) continue;
    const h = hash01(i * 17 + 3);
    tower(ctx, i * 160 + 10, base, 110 + hash01(i) * 50, 160 + h * 320, h);
  }
  for (const i of itemsInRange(x0, x1, 2400)) headquarters(ctx, i * 2400 + 1100, base);
}

function tree(ctx: Ctx, x: number, base: number, s: number): void {
  shaded(ctx, capsule(x, base, x, base - 110 * s, 12 * s), tone(WOOD, 4), 7, 0);
  const crown = smoothClosed([
    [x - 90 * s, base - 120 * s], [x - 100 * s, base - 190 * s], [x - 60 * s, base - 250 * s], [x, base - 270 * s],
    [x + 60 * s, base - 250 * s], [x + 100 * s, base - 190 * s], [x + 90 * s, base - 120 * s], [x, base - 100 * s],
  ]);
  shaded(ctx, crown, { ramp: LEAF, shade: [16 * s, 18 * s], deep: [6 * s, 7 * s], light: [8 * s, 10 * s] }, 9, 0);
  ctx.fillStyle = LEAF.light;
  ctx.fill(ellipse(x - 40 * s, base - 220 * s, 16 * s, 10 * s, -0.4));
}

function bush(ctx: Ctx, x: number, base: number, w: number): void {
  const pts: [number, number][] = [];
  const n = Math.max(3, Math.round(w / 50));
  for (let k = 0; k <= n; k++) pts.push([x + (k / n) * w, base - 60 - (k % 2) * 16]);
  pts.push([x + w + 10, base], [x - 10, base]);
  shaded(ctx, smoothClosed(pts), { ramp: GRASS, shade: [0, 14], deep: [0, 5], light: [0, 7] }, 8, 0);
}

function banner(ctx: Ctx, x: number, base: number, text: string, color: typeof PANEL): void {
  shaded(ctx, capsule(x, base, x, base - 290, 7), tone(STEEL, 3), 6, 0);
  inked(ctx, ellipse(x, base - 296, 12, 12), GOLD.base, 5);
  const flag = new Path2D();
  flag.moveTo(x + 4, base - 270);
  flag.lineTo(x + 84, base - 266);
  flag.lineTo(x + 84, base - 130);
  flag.lineTo(x + 44, base - 150);
  flag.lineTo(x + 4, base - 130);
  flag.closePath();
  shaded(ctx, flag, { ramp: color, shade: [0, 0], light: [0, 0] }, 6, 0);
  ctx.save();
  ctx.translate(x + 46, base - 200);
  ctx.rotate(Math.PI / 2);
  label(ctx, text, 0, 8, { size: 22, color: "#ffffff", tracking: 2 });
  ctx.restore();
}

/** Campus segment i hosts bleachers (drawn live) or trees and banners (cached). */
export const hasBleachers = (i: number): boolean => hash01(i * 7 + 1) < 0.45;

function paintCampus(ctx: Ctx, x0: number, x1: number, base: number): void {
  for (const i of itemsInRange(x0, x1, 1200)) {
    if (hasBleachers(i)) continue;
    const x = i * 1200;
    tree(ctx, x + 150, base, 1);
    banner(ctx, x + 420, base, "PASS IT", PANEL);
    tree(ctx, x + 720, base, 1.2);
    banner(ctx, x + 980, base, "Q4 GOALS", { ...CORAL });
  }
  for (const i of itemsInRange(x0, x1, 400)) bush(ctx, i * 400 + 40, base + 4, 300 + hash01(i) * 60);
}

/** Track: back fence, grass verge, coral lanes with white lines and distance marks. */
function paintTrack(ctx: Ctx, x0: number, x1: number, groundY: number): void {
  const fenceTop = groundY - 70;
  ctx.fillStyle = GRASS.shade;
  ctx.fillRect(x0, groundY - 10, x1 - x0, 60);
  ctx.fillStyle = GRASS.base;
  ctx.fillRect(x0, groundY - 10, x1 - x0, 26);
  for (const i of itemsInRange(x0, x1, 160)) shaded(ctx, capsule(i * 160, fenceTop - 10, i * 160, groundY + 6, 8), tone(FRAME, 3), 6, 0);
  for (const y of [fenceTop + 6, fenceTop + 40]) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(x0 - 10, y);
    ctx.lineTo(x1 + 10, y);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 8;
    ctx.stroke();
  }
  const top = groundY + 50;
  const g = ctx.createLinearGradient(0, top, 0, H);
  g.addColorStop(0, TRACK.shade);
  g.addColorStop(0.08, TRACK.base);
  g.addColorStop(1, TRACK.light);
  ctx.fillStyle = g;
  ctx.fillRect(x0, top, x1 - x0, H - top);
  ctx.fillStyle = "rgba(120,40,20,0.12)";
  for (const i of itemsInRange(x0, x1, 60)) {
    for (let k = 0; k < 6; k++) ctx.fill(ellipse(i * 60 + hash01(i * 37 + k) * 60, top + 20 + hash01(i * 11 + k) * (H - top - 40), 3, 2));
  }
  for (const y of [top + 18, top + 150, top + 330]) {
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(x0, y, x1 - x0, 8);
  }
  for (const i of itemsInRange(x0, x1, 600)) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(i * 600, top + 26, 6, 26);
    ctx.save();
    ctx.globalAlpha = 0.75;
    label(ctx, String((((i % 9) + 9) % 9) + 1), i * 600 + 40, top + 300, { size: 64, color: "#ffffff" });
    ctx.restore();
  }
}

function paintVerge(ctx: Ctx, x0: number, x1: number): void {
  for (const i of itemsInRange(x0, x1, 260)) {
    const x = i * 260 + hash01(i) * 120;
    const h = hash01(i * 5 + 3);
    const y = H - 30;
    const clump: [number, number][] = [];
    for (let k = 0; k <= 8; k++) {
      const u = k / 8;
      const tall = k % 2 === 0 ? 34 + h * 18 : 18;
      clump.push([x - 40 + u * 110, y + 8 - Math.sin(u * Math.PI) * tall]);
    }
    clump.push([x + 74, y + 40], [x - 44, y + 40]);
    shaded(ctx, smoothClosed(clump), { ramp: GRASS, shade: [0, 10], deep: [0, 4], light: [0, 5] }, 7, 0);
    ctx.fillStyle = GRASS.light;
    ctx.fill(ellipse(x - 6, y - 10, 12, 5, -0.3));
    if (h > 0.75) {
      const cone = new Path2D();
      cone.moveTo(x + 120, y - 70);
      cone.lineTo(x + 150, y + 10);
      cone.lineTo(x + 90, y + 10);
      cone.closePath();
      shaded(ctx, cone, { ramp: CORAL, shade: [8, 0], light: [-4, 0] }, 7, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + 104, y - 34, 32, 12);
      inked(ctx, roundRect(x + 80, y + 6, 80, 16, 4), CORAL.shade, 5);
    }
  }
}

export interface RelayDecor {
  drawBack(ctx: Ctx, scroll: number, t: number, mood: CrowdMood): void;
  drawFront(ctx: Ctx, scroll: number): void;
}

export function createRelayDecor(o: CacheOptions, groundY: number): RelayDecor {
  const horizon = groundY - 250;
  const campusBase = groundY - 20;
  let sky: StaticLayer | null = null;
  // Each band paints the decor ahead a slice per frame, before it scrolls in: no frame pays for a whole segment.
  const sliced = { ...o, segment: 1080, keep: 3, slices: 6 };
  const clouds = createStrip({ ...sliced, y: 60, height: 560, paint: paintClouds });
  const skyline = createStrip({ ...sliced, y: horizon - 860, height: 870, paint: (c, a, b) => paintSkyline(c, a, b, horizon) });
  const campus = createStrip({ ...sliced, y: groundY - 420, height: 430, paint: (c, a, b) => paintCampus(c, a, b, campusBase) });
  const track = createStrip({ ...sliced, y: groundY - 90, height: H - groundY + 90, paint: (c, a, b) => paintTrack(c, a, b, groundY) });
  const verge = createStrip({ ...sliced, y: H - 130, height: 130, paint: paintVerge });
  return {
    drawBack(ctx, scroll, t, mood) {
      sky ??= paintStatic(o, 0, 0, W, groundY, (c) => paintSky(c, groundY));
      blitStatic(ctx, sky);
      clouds.draw(ctx, scroll * 0.06 + t * 6, W);
      skyline.draw(ctx, scroll * 0.18, W);
      ctx.fillStyle = "rgba(255,241,210,0.35)";
      ctx.fillRect(0, horizon - 200, W, 220);
      drawCrowds(ctx, scroll * CAMPUS_PARALLAX, campusBase, t, mood, hasBleachers);
      campus.draw(ctx, scroll * CAMPUS_PARALLAX, W);
      track.draw(ctx, scroll, W);
    },
    drawFront(ctx, scroll) {
      verge.draw(ctx, scroll * 1.35, W);
    },
  };
}

