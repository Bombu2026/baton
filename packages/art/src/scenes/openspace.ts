// Suggestion Box: the open space seen from the front. A static backdrop painted once
// (windows on the city, cubicles with colleagues peeking, carpet in perspective) and a
// live air-conditioning vent whose ribbons show the wind.

import { BRAND, CORAL, FRAME, GOLD, INK, PANEL, PAPER, ROOM, STEEL } from "../palette";
import { hash01 } from "../geom";
import { ellipse, inked, label, roundRect, shaded, tone, type Ctx } from "../kit";
import { drawBaton } from "../baton";
import { drawClock, drawForecastBoard, drawMonitor, drawMug, drawPlant, drawStickyNote } from "../props";
import { EMPLOYEES, drawEmployee, staffPose } from "../people";
import { blitStatic, paintStatic, type CacheOptions, type StaticLayer } from "./cache";

const W = 1080;
const H = 1920;

export interface OpenSpaceLayout {
  /** Where the back wall meets the carpet. */
  readonly horizonY: number;
  /** Centre of the air vent (the wind source). */
  readonly ventX: number;
  readonly ventY: number;
}

export const OPEN_SPACE_DEFAULT: OpenSpaceLayout = Object.freeze({ horizonY: 1210, ventX: 540, ventY: 330 });

function windowView(ctx: Ctx, x: number, y: number, w: number, h: number, seed: number): void {
  const frame = roundRect(x, y, w, h, 10);
  shaded(ctx, frame, tone(FRAME, 8), 8, 0);
  const glass = roundRect(x + 18, y + 18, w - 36, h - 36, 4);
  ctx.save();
  ctx.clip(glass);
  const sky = ctx.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, "#9fd8ee");
  sky.addColorStop(1, "#fff0d0");
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);
  for (let k = 0; k < 7; k++) {
    const bw = 50 + hash01(seed + k) * 40;
    const bh = 120 + hash01(seed * 3 + k) * 200;
    const bx = x + 10 + k * (w / 6);
    ctx.fillStyle = k % 2 ? "#cfe8dc" : "#dcefe5";
    ctx.fillRect(bx, y + h - bh, bw, bh);
    ctx.fillStyle = "#b9dccb";
    for (let wy = y + h - bh + 16; wy < y + h - 10; wy += 26) for (let wx = bx + 8; wx < bx + bw - 10; wx += 18) ctx.fillRect(wx, wy, 8, 12);
  }
  if (seed === 1) drawBaton(ctx, { x: x + w * 0.7, y: y + h * 0.35, angle: -Math.PI / 2 + 0.3, length: 120, line: 4, gloss: 0.5 });
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.moveTo(x + w * 0.2, y);
  ctx.lineTo(x + w * 0.35, y);
  ctx.lineTo(x + w * 0.1, y + h);
  ctx.lineTo(x - w * 0.05, y + h);
  ctx.closePath();
  ctx.fill();
  const blind = h * (0.28 + hash01(seed * 9) * 0.2);
  for (let by = y + 18; by < y + 18 + blind; by += 16) {
    ctx.fillStyle = "#f3eee0";
    ctx.fillRect(x, by, w, 12);
    ctx.fillStyle = "#d9cfb6";
    ctx.fillRect(x, by + 10, w, 3);
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.stroke(glass);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 18);
  ctx.lineTo(x + w / 2, y + h - 18);
  ctx.stroke();
  inked(ctx, roundRect(x - 14, y + h - 12, w + 28, 22, 6), FRAME.light, 6);
}

function cubicle(ctx: Ctx, x: number, top: number, w: number, base: number, i: number): void {
  const look = EMPLOYEES[i % EMPLOYEES.length];
  if (look && hash01(i * 5) > 0.2) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 40, top - 300, w + 80, 300 + 4);
    ctx.clip();
    drawEmployee(ctx, { x: x + w * 0.58 + (hash01(i) - 0.5) * 50, y: top + 70, scale: 0.6, look, pose: staffPose("idle", i * 0.7), facing: hash01(i * 3) > 0.5 ? 1 : -1, baton: false, expression: hash01(i * 7) > 0.6 ? "delighted" : "neutral" });
    ctx.restore();
  }
  drawMonitor(ctx, { x: x + w * 0.2, y: top + 4, scale: 0.4, content: i % 2 ? "code" : "chart" });
  const face = roundRect(x, top, w, base - top, 6);
  shaded(ctx, face, { ramp: PANEL, shade: [10, 0], deep: [4, 0], light: [-5, 0] }, 7, 0);
  inked(ctx, roundRect(x - 6, top - 10, w + 12, 18, 6), FRAME.base, 5);
  drawStickyNote(ctx, { x: x + w * 0.8, y: top + 60, scale: 0.6, angle: (hash01(i) - 0.5) * 0.4, color: (["gold", "mint", "coral"] as const)[i % 3] ?? "gold", mark: "lines" });
  inked(ctx, roundRect(x + w / 2 - 50, top + 34, 100, 30, 5), FRAME.base, 4);
  label(ctx, `DEPT ${String(i + 3).padStart(2, "0")}`, x + w / 2, top + 56, { size: 15, color: PANEL.deep, tracking: 1 });
}

function carpet(ctx: Ctx, horizon: number): void {
  const g = ctx.createLinearGradient(0, horizon, 0, H);
  g.addColorStop(0, ROOM.carpetDeep);
  g.addColorStop(1, ROOM.carpet);
  ctx.fillStyle = g;
  ctx.fillRect(0, horizon, W, H - horizon);
  const vp: [number, number] = [W / 2, horizon - 520];
  ctx.strokeStyle = "rgba(10,28,21,0.12)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = -1600; x <= W + 1600; x += 180) {
    const k = (horizon - vp[1]) / (H - vp[1]);
    ctx.moveTo(vp[0] + (x - vp[0]) * k, horizon);
    ctx.lineTo(x, H);
  }
  for (let r = 0; r < 9; r++) {
    const y = horizon + (H - horizon) * ((r / 8) ** 1.6);
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
  for (const [x, y, r] of [[250, horizon + 260, 260], [820, horizon + 420, 300]] as const) {
    const pool = ctx.createRadialGradient(x, y, 10, x, y, r);
    pool.addColorStop(0, "rgba(255,246,206,0.35)");
    pool.addColorStop(1, "rgba(255,246,206,0)");
    ctx.fillStyle = pool;
    ctx.fill(ellipse(x, y, r * 1.4, r * 0.5));
  }
  const rug = new Path2D();
  rug.moveTo(330, horizon + 200);
  rug.lineTo(750, horizon + 200);
  rug.lineTo(880, H - 120);
  rug.lineTo(200, H - 120);
  rug.closePath();
  inked(ctx, rug, "#f4e6c4", 6);
  ctx.save();
  ctx.clip(rug);
  ctx.strokeStyle = CORAL.light;
  ctx.lineWidth = 14;
  ctx.stroke(rug);
  ctx.restore();
}

function paintRoom(ctx: Ctx, L: OpenSpaceLayout): void {
  const horizon = L.horizonY;
  const wall = ctx.createLinearGradient(0, 0, 0, horizon);
  wall.addColorStop(0, ROOM.wallTop);
  wall.addColorStop(0.3, ROOM.wall);
  wall.addColorStop(1, ROOM.wallWarm);
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, horizon);
  ctx.fillStyle = ROOM.ceiling;
  ctx.fillRect(0, 0, W, 170);
  ctx.fillStyle = ROOM.ceilingDeep;
  ctx.fillRect(0, 160, W, 14);
  for (const x of [200, 880]) {
    inked(ctx, roundRect(x - 110, 120, 220, 34, 10), "#fffbe8", 6);
    const glow = ctx.createLinearGradient(0, 150, 0, 520);
    glow.addColorStop(0, "rgba(255,246,206,0.55)");
    glow.addColorStop(1, "rgba(255,246,206,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.moveTo(x - 110, 154);
    ctx.lineTo(x + 110, 154);
    ctx.lineTo(x + 240, 560);
    ctx.lineTo(x - 240, 560);
    ctx.closePath();
    ctx.fill();
  }
  windowView(ctx, 50, 420, 340, 430, 1);
  windowView(ctx, 690, 420, 340, 430, 2);
  drawClock(ctx, { x: 540, y: 520, hours: 4.8 });
  drawForecastBoard(ctx, { x: 540, y: 880, easel: false, scale: 0.92 });
  ctx.fillStyle = PANEL.base;
  ctx.fillRect(0, horizon - 300, W, 300);
  ctx.fillStyle = PANEL.light;
  ctx.fillRect(0, horizon - 300, W, 8);
  inked(ctx, roundRect(-10, horizon - 316, W + 20, 22, 6), FRAME.base, 6);
  for (let x = 30; x < W; x += 120) {
    ctx.strokeStyle = PANEL.shade;
    ctx.lineWidth = 4;
    ctx.strokeRect(x, horizon - 270, 90, 240);
  }
  for (let i = 0; i < 4; i++) cubicle(ctx, 20 + i * 270, horizon - 210, 230, horizon, i);
  inked(ctx, roundRect(-10, horizon - 6, W + 20, 18, 4), FRAME.shade, 6);
  carpet(ctx, horizon);
  drawPlant(ctx, { x: 980, y: H - 30, scale: 1.6, sway: 0.4 });
  const desk = roundRect(-40, H - 210, 330, 60, 12);
  shaded(ctx, desk, tone({ base: "#d79a5c", shade: "#bb7c43", deep: "#955c2c", light: "#f2c08a" }, 8), 8, 0);
  shaded(ctx, roundRect(-40, H - 156, 300, 200, 8), tone({ base: "#c4884d", shade: "#a86f39", deep: "#865527", light: "#dfa970" }, 8), 8, 0);
  drawMug(ctx, { x: 200, y: H - 250, scale: 0.9, steam: 0.3 });
  inked(ctx, roundRect(20, H - 240, 110, 34, 4), PAPER.base, 5);
  inked(ctx, roundRect(30, H - 252, 110, 34, 4), PAPER.light, 5);
}

/** AC vent with ribbons blown by the wind (-3..3 notches): the wind gauge of the room. */
export function drawAirVent(ctx: Ctx, x: number, y: number, wind: number, t: number): void {
  const w = 300;
  const h = 70;
  shaded(ctx, roundRect(x - w / 2, y - h / 2, w, h, 12), tone(STEEL, 6), 7, 0);
  ctx.fillStyle = "#2f4a42";
  ctx.fill(roundRect(x - w / 2 + 16, y - h / 2 + 14, w - 32, h - 28, 6));
  ctx.strokeStyle = STEEL.light;
  ctx.lineWidth = 4;
  for (let k = 0; k < 9; k++) {
    const lx = x - w / 2 + 30 + k * 30;
    ctx.beginPath();
    ctx.moveTo(lx + wind * 3, y - h / 2 + 16);
    ctx.lineTo(lx - wind * 3, y + h / 2 - 16);
    ctx.stroke();
  }
  const colors = [BRAND.baton, CORAL.base, GOLD.base, BRAND.mint];
  colors.forEach((c, k) => {
    const rx = x - 105 + k * 70;
    const len = 70 + Math.abs(wind) * 10;
    const ang = Math.PI / 2 - wind * 0.4;
    const p = new Path2D();
    const steps = 10;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const wav = Math.sin(t * 9 + u * 5 + k) * (6 + Math.abs(wind) * 3) * u;
      const px = rx + Math.cos(ang) * len * u - Math.sin(ang) * wav;
      const py = y + h / 2 - 4 + Math.sin(ang) * len * u + Math.cos(ang) * wav;
      if (s === 0) p.moveTo(px, py);
      else p.lineTo(px, py);
    }
    ctx.lineCap = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 15;
    ctx.stroke(p);
    ctx.strokeStyle = c;
    ctx.lineWidth = 8;
    ctx.stroke(p);
  });
  if (wind !== 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    for (let k = 0; k < Math.abs(wind) + 1; k++) {
      const phase = (t * 1.4 + k * 0.37) % 1;
      const sx = x + Math.sign(wind) * (120 + phase * 320);
      const sy = y + 150 + k * 70;
      ctx.globalAlpha = 1 - phase;
      ctx.beginPath();
      ctx.moveTo(sx - Math.sign(wind) * 60, sy);
      ctx.quadraticCurveTo(sx, sy - 14, sx + Math.sign(wind) * 40, sy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

export interface OpenSpaceScene {
  /** Backdrop and the vent. `wind` in notches (-3..3), t in seconds. */
  drawBack(ctx: Ctx, wind: number, t: number): void;
}

export function createOpenSpaceScene(o: CacheOptions, layout: OpenSpaceLayout = OPEN_SPACE_DEFAULT): OpenSpaceScene {
  let room: StaticLayer | null = null;
  return {
    drawBack(ctx, wind, t) {
      room ??= paintStatic(o, 0, 0, W, H, (c) => paintRoom(c, layout));
      blitStatic(ctx, room);
      drawAirVent(ctx, layout.ventX, layout.ventY, wind, t);
    },
  };
}
