// Pass the Baton: the relay track round headquarters, seen from the side. Five planes:
// sky and sun (static), clouds (0.06x), skyline with the HQ tower (0.18x), campus with
// trees, banners and bleachers (0.5x), the track itself (1x), and grass in front (1.35x).

import { BRAND, CLOTH, CORAL, FRAME, GOLD, GRASS, HAIR, INK, LEAF, PANEL, SKIN, STEEL, TRACK, WOOD } from "../palette";
import { hash01 } from "../geom";
import { capsule, ellipse, inked, label, roundRect, shaded, smoothClosed, tone, type Ctx } from "../kit";
import { drawBaton } from "../baton";
import { blitStatic, createStrip, itemsInRange, paintStatic, type CacheOptions, type StaticLayer, type StripLayer } from "./cache";

const W = 1080;
const H = 1920;

export interface RelayLayout {
  /** Top of the grass in front of the fence, art units. */
  readonly groundY: number;
}

export const RELAY_DEFAULT: RelayLayout = Object.freeze({ groundY: 1356 });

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

function birds(ctx: Ctx, x: number, y: number): void {
  ctx.strokeStyle = "rgba(10,28,21,0.55)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (const [dx, dy] of [[0, 0], [40, 18], [-36, 22]] as const) {
    ctx.beginPath();
    ctx.moveTo(x + dx - 12, y + dy);
    ctx.quadraticCurveTo(x + dx - 6, y + dy - 8, x + dx, y + dy);
    ctx.quadraticCurveTo(x + dx + 6, y + dy - 8, x + dx + 12, y + dy);
    ctx.stroke();
  }
}

function paintClouds(ctx: Ctx, x0: number, x1: number): void {
  for (const i of itemsInRange(x0, x1, 700)) {
    const h = hash01(i * 13 + 2);
    cloud(ctx, i * 700 + 200 + h * 300, 180 + h * 260, 0.6 + hash01(i * 7) * 0.6);
    if (h > 0.55 && h < 0.75) birds(ctx, i * 700 + 520, 300 + h * 100);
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

/** Baton Corporation headquarters: a classical front, a tower and the baton on top. */
function headquarters(ctx: Ctx, x: number, base: number): void {
  const cx = x + 260;
  tower(ctx, cx - 110, base - 120, 220, 560, 0.8);
  drawBaton(ctx, { x: cx, y: base - 760, angle: -Math.PI / 2 + 0.25, length: 210, line: 6, gloss: 0.6 });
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

const CROWD_SKIN = [SKIN.porcelain, SKIN.sand, SKIN.olive, SKIN.umber, SKIN.ebony];
const CROWD_TOP = [CLOTH.mintHoodie, CLOTH.mustard, CLOTH.coral, CLOTH.denim, CLOTH.teal, CLOTH.plum, CLOTH.cream];
const CROWD_HAIR = [HAIR.ink, HAIR.chestnut, HAIR.copper, HAIR.black, HAIR.silver];

/** Three rows of seated colleagues cheering on painted bleachers. */
function bleachers(ctx: Ctx, x: number, base: number, i: number): void {
  const w = 600;
  for (let r = 0; r < 3; r++) {
    const y = base - 40 - r * 70;
    inked(ctx, roundRect(x, y, w, 22, 4), r % 2 ? FRAME.base : FRAME.shade, 5);
    for (let k = 0; k < 9; k++) {
      const h = hash01(i * 101 + r * 13 + k);
      if (h < 0.15) continue;
      const px = x + 30 + k * 64 + (r % 2) * 20;
      const skin = CROWD_SKIN[Math.floor(h * 5)] ?? SKIN.sand;
      const top = CROWD_TOP[Math.floor(hash01(h * 1000) * CROWD_TOP.length)] ?? CLOTH.cream;
      const hair = CROWD_HAIR[Math.floor(hash01(h * 777) * CROWD_HAIR.length)] ?? HAIR.ink;
      const arms = h > 0.6;
      if (arms) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 14;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(px - 14, y - 30);
        ctx.lineTo(px - 26, y - 70);
        ctx.moveTo(px + 14, y - 30);
        ctx.lineTo(px + 26, y - 70);
        ctx.stroke();
        ctx.strokeStyle = top.base;
        ctx.lineWidth = 7;
        ctx.stroke();
      }
      shaded(ctx, roundRect(px - 20, y - 40, 40, 42, 14), tone(top, 4), 6, 0);
      shaded(ctx, ellipse(px, y - 58, 18, 18), tone(skin, 4), 6, 0);
      ctx.fillStyle = hair.base;
      ctx.fill(ellipse(px - 2, y - 70, 17, 8));
      ctx.fillStyle = INK;
      ctx.fill(ellipse(px + 5, y - 58, 2.4, 3.2));
      ctx.fill(ellipse(px + 13, y - 59, 2, 3));
      if (arms) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(px + 9, y - 50, 4, 0.2, Math.PI - 0.2);
        ctx.stroke();
      }
    }
  }
  inked(ctx, roundRect(x + 150, base - 330, 300, 70, 10), PANEL.base, 6);
  label(ctx, "GO TEAM BATON!", x + 300, base - 284, { size: 28, color: "#ffffff", tracking: 2 });
}

function paintCampus(ctx: Ctx, x0: number, x1: number, base: number): void {
  for (const i of itemsInRange(x0, x1, 1200)) {
    const x = i * 1200;
    const h = hash01(i * 7 + 1);
    if (h < 0.45) bleachers(ctx, x + 80, base, i);
    else {
      tree(ctx, x + 150, base, 1);
      banner(ctx, x + 420, base, "PASS IT", PANEL);
      tree(ctx, x + 720, base, 1.2);
      banner(ctx, x + 980, base, "Q4 GOALS", { ...CORAL });
    }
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
  for (const i of itemsInRange(x0, x1, 160)) {
    const px = i * 160;
    shaded(ctx, capsule(px, fenceTop - 10, px, groundY + 6, 8), tone(FRAME, 3), 6, 0);
  }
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
    for (let k = 0; k < 6; k++) {
      const h = hash01(i * 37 + k);
      ctx.fill(ellipse(i * 60 + h * 60, top + 20 + hash01(i * 11 + k) * (H - top - 40), 3, 2));
    }
  }
  const lanes = [top + 18, top + 150, top + 330];
  for (const y of lanes) {
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(x0, y, x1 - x0, 8);
  }
  for (const i of itemsInRange(x0, x1, 600)) {
    const x = i * 600;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(x, top + 26, 6, 26);
    ctx.save();
    ctx.globalAlpha = 0.75;
    label(ctx, String(((i % 9) + 9) % 9 + 1), x + 40, top + 300, { size: 64, color: "#ffffff" });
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

export interface RelayZone {
  /** Start and end of the exchange zone and the white line, art units on screen. */
  readonly x0: number;
  readonly x1: number;
  readonly lineX: number;
  /** Optional label under the track, e.g. "WIDE". */
  readonly label?: string;
}

/** Exchange zone painted on the lanes: a mint band, dashed edges, the white line. */
export function drawRelayZone(ctx: Ctx, zone: RelayZone, layout: RelayLayout = RELAY_DEFAULT): void {
  const top = layout.groundY + 76;
  const bottom = layout.groundY + 330;
  ctx.save();
  ctx.fillStyle = "rgba(196,255,222,0.55)";
  ctx.fillRect(zone.x0, top, zone.x1 - zone.x0, bottom - top);
  ctx.save();
  ctx.beginPath();
  ctx.rect(zone.x0, top, zone.x1 - zone.x0, bottom - top);
  ctx.clip();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 10;
  for (let x = zone.x0 - (bottom - top); x < zone.x1; x += 34) {
    ctx.beginPath();
    ctx.moveTo(x, bottom);
    ctx.lineTo(x + (bottom - top), top);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.setLineDash([18, 14]);
  for (const x of [zone.x0, zone.x1]) {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = INK;
  ctx.fillRect(zone.lineX - 9, top - 6, 18, bottom - top + 12);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(zone.lineX - 5, top - 2, 10, bottom - top + 4);
  if (zone.label) {
    inked(ctx, roundRect((zone.x0 + zone.x1) / 2 - 80, bottom + 30, 160, 52, 12), BRAND.forestRaised, 5);
    label(ctx, zone.label, (zone.x0 + zone.x1) / 2, bottom + 66, { size: 26, color: BRAND.mint, tracking: 3 });
  }
  ctx.restore();
}

export interface RelayScene {
  drawBack(ctx: Ctx, scroll: number, t: number): void;
  drawFront(ctx: Ctx, scroll: number): void;
}

export function createRelayScene(o: CacheOptions, layout: RelayLayout = RELAY_DEFAULT): RelayScene {
  const g = layout.groundY;
  const horizon = g - 250;
  let sky: StaticLayer | null = null;
  const clouds: StripLayer = createStrip({ ...o, y: 60, height: 560, segment: 1080, keep: 3, paint: paintClouds });
  const skyline: StripLayer = createStrip({ ...o, y: horizon - 820, height: 830, segment: 1080, keep: 3, paint: (c, a, b) => paintSkyline(c, a, b, horizon) });
  const campus: StripLayer = createStrip({ ...o, y: g - 420, height: 430, segment: 1080, keep: 3, paint: (c, a, b) => paintCampus(c, a, b, g - 20) });
  const track: StripLayer = createStrip({ ...o, y: g - 90, height: H - g + 90, segment: 1080, keep: 3, paint: (c, a, b) => paintTrack(c, a, b, g) });
  const verge: StripLayer = createStrip({ ...o, y: H - 130, height: 130, segment: 1080, keep: 3, paint: paintVerge });
  return {
    drawBack(ctx, scroll, t) {
      sky ??= paintStatic(o, 0, 0, W, g, (c) => paintSky(c, g));
      blitStatic(ctx, sky);
      clouds.draw(ctx, scroll * 0.06 + t * 6, W);
      skyline.draw(ctx, scroll * 0.18, W);
      ctx.fillStyle = "rgba(255,241,210,0.35)";
      ctx.fillRect(0, horizon - 200, W, 220);
      campus.draw(ctx, scroll * 0.5, W);
      track.draw(ctx, scroll, W);
    },
    drawFront(ctx, scroll) {
      verge.draw(ctx, scroll * 1.35, W);
    },
  };
}
