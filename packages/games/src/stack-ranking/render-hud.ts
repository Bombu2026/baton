import {
  BRAND,
  CORAL,
  drawHudBand,
  drawHudIcon,
  drawPill,
  FRAME,
  GOLD,
  INK,
  inked,
  inkText,
  label,
  PANEL,
  roundRect,
  shaded,
  tone,
  WOOD,
  type Ctx,
} from "@baton/art";
import { ART_W, CAL_Y, CELL, cellX, cellY, GRID_W, GRID_X, GRID_Y, HUD_H, SIDE_CX, TRAY_Y } from "./render-layout";
import { drawRods } from "./render-baton";
import { shapeRods } from "./render-pieces";
import { backOut } from "./render-track";
import { pieceCells } from "./rules-pieces";
import { DURATION_TICKS, TICK_RATE } from "./rules";

const PILL_W = 250;
const PILL_H = 92;
const PILL_Y = 50;
const TRAY_CELL = 40;
const INVITE_X = GRID_X + GRID_W / 2;

export function formatClock(tick: number): string {
  const left = Math.max(0, DURATION_TICKS - tick);
  const seconds = Math.ceil(left / TICK_RATE);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export interface HudValues {
  readonly score: number;
  /** 0..1, how fresh the last gain is. */
  readonly pop: number;
  readonly rows: number;
  readonly tick: number;
  /** 0..1 at each second boundary of the last ten seconds. */
  readonly beat: number;
}

function scoreNumber(ctx: Ctx, value: number, pop: number): void {
  const x = ART_W / 2;
  label(ctx, "SCORE", x, 50, { size: 24, color: BRAND.mint, tracking: 6 });
  const k = 1 + 0.2 * pop;
  ctx.save();
  ctx.translate(x, 148);
  ctx.scale(k, k);
  const g = ctx.createLinearGradient(0, -80, 0, 0);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  inkText(ctx, { text: value.toLocaleString("en-US"), x: 0, y: 0, size: 92, fill: g, line: 15, drop: 7 });
  ctx.restore();
}

function timerPill(ctx: Ctx, tick: number, beat: number): void {
  const leftTicks = Math.max(0, DURATION_TICKS - tick);
  const alert = leftTicks <= 10 * TICK_RATE && leftTicks > 0;
  const x = ART_W - 24 - PILL_W;
  const k = 1 + 0.12 * beat;
  ctx.save();
  ctx.translate(x + PILL_W / 2, PILL_Y + PILL_H / 2);
  ctx.scale(k, k);
  ctx.translate(-(x + PILL_W / 2), -(PILL_Y + PILL_H / 2));
  drawPill(ctx, x, PILL_Y, PILL_W, PILL_H);
  if (alert) {
    ctx.fillStyle = `rgba(255,107,94,${0.25 + 0.35 * beat})`;
    ctx.fill(roundRect(x + 4, PILL_Y + 4, PILL_W - 8, PILL_H - 8, PILL_H / 2));
  }
  drawHudIcon(ctx, "timer", x + 56, PILL_Y + PILL_H / 2, leftTicks / DURATION_TICKS);
  inkText(ctx, { text: formatClock(tick), x: x + 104, y: PILL_Y + PILL_H / 2 + 18, size: 50, fill: alert ? CORAL.light : BRAND.cream, line: 0, align: "left" });
  ctx.restore();
}

function rowsPill(ctx: Ctx, rows: number): void {
  const text = String(rows);
  drawPill(ctx, 24, PILL_Y, PILL_W, PILL_H);
  drawHudIcon(ctx, "rows", 24 + 56, PILL_Y + PILL_H / 2);
  inkText(ctx, { text, x: 24 + 104, y: PILL_Y + PILL_H / 2 + 18, size: 50, fill: BRAND.cream, line: 0, align: "left" });
  ctx.save();
  ctx.font = "800 50px Manrope, sans-serif";
  const w = ctx.measureText(text).width;
  ctx.restore();
  label(ctx, rows === 1 ? "ROW" : "ROWS", 24 + 104 + w + 12, PILL_Y + PILL_H / 2 + 12, { size: 22, color: BRAND.mint, tracking: 2, align: "left" });
}

export function drawHudBandOnly(ctx: Ctx): void {
  drawHudBand(ctx, 0, HUD_H);
  ctx.fillStyle = INK;
  ctx.fillRect(0, HUD_H - 6, ART_W, 6);
}

export function drawHud(ctx: Ctx, v: HudValues): void {
  rowsPill(ctx, v.rows);
  scoreNumber(ctx, v.score, v.pop);
  timerPill(ctx, v.tick, v.beat);
}

/** The in-tray on the wall holds the next baton. `slide` 0..1 brings a fresh one in. */
export function drawTray(ctx: Ctx, kind: number | undefined, slide: number): void {
  const cx = SIDE_CX;
  const top = TRAY_Y;
  inked(ctx, roundRect(cx - 52, top, 104, 40, 10), FRAME.base, 5);
  label(ctx, "NEXT", cx, top + 30, { size: 24, color: PANEL.deep, tracking: 5 });
  shaded(ctx, roundRect(cx - 96, top + 52, 192, 148, 16), tone(PANEL, 7), 8, 0);
  ctx.fillStyle = "#1d6b44";
  ctx.fill(roundRect(cx - 80, top + 66, 160, 116, 10));
  if (kind !== undefined) {
    const cells = pieceCells(kind, 0);
    const minX = Math.min(...cells.map((c) => c.dx));
    const maxX = Math.max(...cells.map((c) => c.dx));
    const minY = Math.min(...cells.map((c) => c.dy));
    const maxY = Math.max(...cells.map((c) => c.dy));
    const w = (maxX - minX + 1) * TRAY_CELL;
    const h = (maxY - minY + 1) * TRAY_CELL;
    const enter = backOut(Math.min(1, slide), 1.6);
    const x = cx - w / 2 - minX * TRAY_CELL + (1 - enter) * 160;
    const y = top + 124 - h / 2 - minY * TRAY_CELL;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - 80, top + 56, 160, 140);
    ctx.clip();
    drawRods(ctx, shapeRods(kind, 0), { x, y, size: TRAY_CELL });
    ctx.restore();
  }
  shaded(ctx, roundRect(cx - 100, top + 170, 200, 34, 10), tone(PANEL, 5), 7, 3);
}

/** Wall calendar showing the fiscal quarter, which sets the falling pace. */
export function drawCalendar(ctx: Ctx, quarter: number, flip: number): void {
  const cx = SIDE_CX;
  const top = CAL_Y;
  const page = (q: number, lift: number): void => {
    ctx.save();
    ctx.translate(cx + lift * 70, top + 30 + lift * lift * 260);
    ctx.rotate(0.6 * lift);
    ctx.globalAlpha = Math.max(0, 1 - lift);
    inked(ctx, roundRect(-80, 0, 160, 190, 12), FRAME.light, 6);
    inked(ctx, roundRect(-80, 0, 160, 50, 12), CORAL.base, 6);
    label(ctx, "QUARTER", 0, 36, { size: 22, color: "#ffffff", tracking: 3 });
    inkText(ctx, { text: `Q${q}`, x: 0, y: 140, size: 76, fill: PANEL.deep, line: 0 });
    for (let i = 0; i < 4; i++) inked(ctx, roundRect(-52 + i * 28, 160, 20, 12, 6), i < q ? PANEL.base : FRAME.shade, 3);
    ctx.restore();
  };
  page(quarter, 0);
  if (flip < 1 && quarter > 1) page(quarter - 1, Math.max(0, flip));
  for (const rx of [cx - 44, cx + 44]) inked(ctx, roundRect(rx - 6, top + 14, 12, 34, 6), WOOD.deep, 4);
}

/** One line over the live cabinet, until the first gesture. */
export function drawInvite(ctx: Ctx, fade: number, now: number): void {
  if (fade <= 0) return;
  const y = GRID_Y + CELL * 9.2;
  const w = 770;
  const bob = Math.sin(now / 320) * 6;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(INVITE_X, y + bob);
  inked(ctx, roundRect(-w / 2 + 8, 10, w, 96, 48), INK, 0);
  inked(ctx, roundRect(-w / 2, 0, w, 96, 48), FRAME.base, 8);
  label(ctx, "Slide to move · tap to turn · flick down to drop", 0, 60, { size: 31, color: INK, weight: 700, tracking: 0 });
  ctx.restore();
}

/** Discreet gesture marks around the first baton, each gone once its gesture is used. */
export function drawHints(ctx: Ctx, col: number, row: number, w: number, h: number, used: number, now: number, fade: number): void {
  if (fade <= 0) return;
  const pulse = (now % 900) / 900;
  const midY = cellY(row + h / 2);
  ctx.save();
  ctx.globalAlpha = fade * 0.95;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const chevron = (x: number, y: number, dx: number, dy: number, s: number): void => {
    const p = new Path2D();
    p.moveTo(x - dy * s - dx * s * 0.5, y - dx * s - dy * s * 0.5);
    p.lineTo(x + dx * s * 0.5, y + dy * s * 0.5);
    p.lineTo(x + dy * s - dx * s * 0.5, y + dx * s - dy * s * 0.5);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 22;
    ctx.stroke(p);
    ctx.strokeStyle = BRAND.baton;
    ctx.lineWidth = 11;
    ctx.stroke(p);
  };
  if ((used & 6) === 0) {
    const off = 18 * pulse;
    chevron(cellX(col) - 34 - off, midY, -1, 0, 22);
    chevron(cellX(col + w) + 34 + off, midY, 1, 0, 22);
  }
  if ((used & 16) === 0) {
    for (let k = 0; k < 3; k++) {
      ctx.globalAlpha = fade * (0.35 + 0.65 * ((pulse * 3 + 3 - k) % 3) / 3);
      chevron(cellX(col + w / 2), cellY(row + h) + 40 + k * 34, 0, 1, 22);
    }
    ctx.globalAlpha = fade;
  }
  if ((used & 8) === 0) {
    const cx = cellX(col + w) - 6;
    const cy = cellY(row) + 22;
    const spin = ((now % 1400) / 1400) * 0.5;
    const arc = new Path2D();
    arc.arc(cx, cy, 40, -Math.PI * 0.95 + spin, Math.PI * 0.35 + spin);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 22;
    ctx.stroke(arc);
    ctx.strokeStyle = BRAND.baton;
    ctx.lineWidth = 11;
    ctx.stroke(arc);
    const a = Math.PI * 0.35 + spin;
    const hx = cx + Math.cos(a) * 40;
    const hy = cy + Math.sin(a) * 40;
    const head = new Path2D();
    head.moveTo(hx + Math.cos(a + Math.PI / 2) * 26, hy + Math.sin(a + Math.PI / 2) * 26);
    head.lineTo(hx + Math.cos(a) * 20, hy + Math.sin(a) * 20);
    head.lineTo(hx - Math.cos(a) * 20, hy - Math.sin(a) * 20);
    head.closePath();
    inked(ctx, head, BRAND.baton, 7);
  }
  ctx.restore();
}
