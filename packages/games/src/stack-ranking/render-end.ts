import {
  BRAND,
  CORAL,
  FRAME,
  GOLD,
  hash01,
  INK,
  inked,
  inkText,
  label,
  PANEL,
  roundRect,
  sparkle,
  type Ctx,
} from "@baton/art";
import { ART_H, ART_W, CAB_X, CELL, cellX, cellY, FLOOR_Y, GRID_Y } from "./render-layout";
import { drawRods } from "./render-baton";
import type { Group } from "./render-pieces";
import { backOut, cubicOut } from "./render-track";
import { filedLabel } from "./render-stamp";

// The two endings. A full cabinet shudders, tips over and spills its batons; a closed
// quarter gets its stamp. Both end on the results card. Everything is a closed form of the
// time since the end, so a frozen frame and a live one agree.
export const SHUDDER_MS = 420;
export const TIP_MS = 640;
export const CRASH_MS = SHUDDER_MS + TIP_MS;
const GRAVITY = 0.0048;
const SLIDE_OUT = 320;
export const CARD_DELAY_FULL = CRASH_MS + 380;
export const CARD_DELAY_TIME = 900;
export const CARD_IN_MS = 380;
export const COUNT_MS = 1000;
export const PIVOT_X = CAB_X + 8;
export const PIVOT_Y = FLOOR_Y;

export interface Tip {
  readonly angle: number;
  /** Radians per ms. */
  readonly spin: number;
  readonly dx: number;
}

/** Pose of the cabinet `t` ms after it overflowed: a shudder, then an accelerating fall. */
export function cabinetTip(t: number): Tip {
  if (t < 0) return { angle: 0, spin: 0, dx: 0 };
  if (t < SHUDDER_MS) {
    const k = t / SHUDDER_MS;
    return { angle: 0.03 * Math.sin(t / 22) * k, spin: 0, dx: 7 * Math.sin(t / 15) * k };
  }
  const u = Math.min(1, (t - SHUDDER_MS) / TIP_MS);
  const slide = t > CRASH_MS ? -Math.min(SLIDE_OUT, (t - CRASH_MS) * 1.4) : 0;
  return { angle: -(Math.PI / 2) * u * u, spin: -(Math.PI / 2) * (2 * u) / TIP_MS, dx: slide };
}

const releaseAngle = (row: number): number => 0.08 + 0.5 * (row / 14);

function releaseTime(row: number): number {
  const u = Math.sqrt(releaseAngle(row) / (Math.PI / 2));
  return SHUDDER_MS + u * TIP_MS;
}

function rotateAround(x: number, y: number, angle: number): readonly [number, number] {
  const dx = x - PIVOT_X;
  const dy = y - PIVOT_Y;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [PIVOT_X + dx * c - dy * s, PIVOT_Y + dx * s + dy * c];
}

/** Draws every baton of the toppled cabinet: carried by it, then thrown free. */
export function drawSpill(ctx: Ctx, groups: readonly Group[], t: number): void {
  const tip = cabinetTip(t);
  groups.forEach((g, i) => {
    const w = Math.max(...g.cells.map((c) => c.col)) + 1;
    const h = Math.max(...g.cells.map((c) => c.row)) + 1;
    const lx = cellX(g.col + w / 2) + tip.dx;
    const ly = cellY(g.row + h / 2);
    const tr = releaseTime(g.row + h / 2);
    let x: number;
    let y: number;
    let angle: number;
    if (t < tr) {
      [x, y] = rotateAround(lx, ly, tip.angle);
      angle = tip.angle;
    } else {
      const at = cabinetTip(tr);
      const [x0, y0] = rotateAround(lx, ly, at.angle);
      const vx = -(y0 - PIVOT_Y) * at.spin + (hash01(i * 7 + 1) - 0.5) * 0.5;
      const vy = (x0 - PIVOT_X) * at.spin - 0.25 - hash01(i * 13 + 5) * 0.5;
      const dt = t - tr;
      x = x0 + vx * dt;
      y = y0 + vy * dt + 0.5 * GRAVITY * dt * dt;
      angle = at.angle + (at.spin + (hash01(i * 31 + 3) - 0.5) * 0.02) * dt;
    }
    if (y > ART_H + 400 || x < -600) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    drawRods(ctx, g.cells, { x: (-w * CELL) / 2, y: (-h * CELL) / 2, size: CELL });
    ctx.restore();
  });
}

/** The "QUARTER CLOSED" stamp slammed across the cabinet when the clock runs out. */
export function drawClosedStamp(ctx: Ctx, t: number): void {
  if (t < 0) return;
  const k = t < 140 ? 2.4 - 1.4 * cubicOut(t / 140) : 1;
  ctx.save();
  ctx.translate(ART_W / 2 - 60, GRID_Y + CELL * 6);
  ctx.rotate(-0.1);
  ctx.scale(k, k);
  ctx.globalAlpha = Math.min(1, t / 60 + 0.2);
  inked(ctx, roundRect(-330 + 10, -70 + 14, 660, 150, 22), INK, 0);
  inked(ctx, roundRect(-330, -70, 660, 150, 22), FRAME.light, 10);
  ctx.strokeStyle = PANEL.deep;
  ctx.lineWidth = 7;
  ctx.stroke(roundRect(-312, -52, 624, 114, 12));
  label(ctx, "QUARTER CLOSED", 0, 26, { size: 62, color: PANEL.deep, tracking: 4 });
  ctx.restore();
}

export interface EndCard {
  readonly kind: "full" | "time";
  readonly score: number;
  readonly rows: number;
  readonly pieces: number;
  readonly best: number;
  readonly quarter: number;
}

function statRow(ctx: Ctx, cx: number, y: number, name: string, value: string, odd: boolean): void {
  inked(ctx, roundRect(cx - 330, y, 660, 70, 18), odd ? FRAME.shade : FRAME.light, 5);
  label(ctx, name, cx - 300, y + 47, { size: 32, color: INK, align: "left", weight: 700, font: '"DM Sans", Manrope, system-ui, sans-serif' });
  label(ctx, value, cx + 300, y + 48, { size: 38, color: PANEL.deep, align: "right" });
}

/** Results card. `t` is ms since the card started to come in. */
export function drawEndCard(ctx: Ctx, card: EndCard, t: number): void {
  if (t < 0) return;
  const dim = Math.min(1, t / 250);
  ctx.fillStyle = `rgba(10,28,21,${0.55 * dim})`;
  ctx.fillRect(0, 0, ART_W, ART_H);
  const cx = ART_W / 2;
  const h = 900;
  const top = ART_H / 2 - h / 2 + 40;
  const intro = backOut(Math.min(1, t / CARD_IN_MS), 1.6);
  ctx.save();
  ctx.translate(cx, ART_H / 2);
  ctx.scale(intro, intro);
  ctx.translate(-cx, -ART_H / 2);
  inked(ctx, roundRect(cx - 430 + 10, top + 16, 860, h, 40), INK, 0);
  inked(ctx, roundRect(cx - 430, top, 860, h, 40), FRAME.base, 9);
  const full = card.kind === "full";
  const title = full ? "CABINET FULL" : "QUARTER CLOSED";
  const tg = ctx.createLinearGradient(0, top + 60, 0, top + 120);
  tg.addColorStop(0, full ? "#ffd2c6" : "#fff7d6");
  tg.addColorStop(1, full ? CORAL.base : GOLD.base);
  inkText(ctx, { text: title, x: cx, y: top + 116, size: 70, fill: tg, line: 14, drop: 6, tracking: 3 });
  inked(ctx, roundRect(cx - 330, top + 160, 660, 250, 30), BRAND.forestDeep, 7);
  label(ctx, "FINAL SCORE", cx, top + 218, { size: 30, color: BRAND.mint, tracking: 5 });
  const shown = Math.round(card.score * cubicOut(Math.min(1, Math.max(0, (t - CARD_IN_MS) / COUNT_MS))));
  const land = t > CARD_IN_MS + COUNT_MS && t < CARD_IN_MS + COUNT_MS + 260 ? 1 + 0.18 * (1 - (t - CARD_IN_MS - COUNT_MS) / 260) : 1;
  const g = ctx.createLinearGradient(0, -110, 0, 0);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  ctx.save();
  ctx.translate(cx, top + 370);
  ctx.scale(land, land);
  inkText(ctx, { text: shown.toLocaleString("en-US"), x: 0, y: 0, size: 136, fill: g, line: 18, drop: 9 });
  ctx.restore();
  if (card.best >= 2) {
    ctx.save();
    ctx.translate(cx + 268, top + 206);
    ctx.rotate(0.16);
    inked(ctx, roundRect(-112, -30, 224, 60, 18), CORAL.base, 7);
    label(ctx, `${filedLabel(card.best).split(" ")[0] ?? ""}!`, 0, 11, { size: 27, color: "#ffffff", tracking: 2 });
    ctx.restore();
    for (const [x, y, r] of [[cx - 300, top + 190, 26], [cx + 330, top + 390, 18]] as const) {
      const p = sparkle(x, y, r);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.stroke(p);
      ctx.fillStyle = GOLD.light;
      ctx.fill(p);
    }
  }
  statRow(ctx, cx, top + 450, "Rows filed", String(card.rows), false);
  statRow(ctx, cx, top + 534, "Batons filed", String(card.pieces), true);
  statRow(ctx, cx, top + 618, "Best filing", card.best > 0 ? `${card.best} row${card.best > 1 ? "s" : ""}` : "none", false);
  statRow(ctx, cx, top + 702, full ? "Cabinet gave way in" : "Quarters worked", `Q${card.quarter}`, true);
  label(ctx, full ? "Too many files, not enough drawers." : "HR thanks you for your service.", cx, top + h - 50, { size: 30, color: "#6f8f81", weight: 600 });
  ctx.restore();
}
