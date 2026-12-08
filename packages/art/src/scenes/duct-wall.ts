// Air duct back wall, painted per segment: panels that never repeat in the same order,
// vents with office light behind them, lamps, pipes, posters, stencils and stains.

import { BRAND, CORAL, FRAME, GOLD, INK, PANEL, PAPER, ROOM, STEEL } from "../palette";

const FRAME_CREAM = FRAME.base;
import { hash01 } from "../geom";
import { capsule, ellipse, inked, label, roundRect, shaded, tone, type Ctx } from "../kit";
import { drawArrowSign, drawBadge, drawClock, drawForecastBoard, drawStickyNote, type NoteMark } from "../props";
import { drawBaton } from "../baton";
import { DUCT } from "./duct-geometry";
import { itemsInRange } from "./cache";

export const PANEL_W = 300;
const TOP = DUCT.BACK_CEIL;
const BOTTOM = DUCT.BACK_FLOOR;
const ROWS = [TOP, TOP + 340, BOTTOM - 330, BOTTOM] as const;

type PanelKind = "plain" | "vent" | "poster" | "pipe" | "lamp" | "notes" | "stencil" | "stain";

const EVEN: readonly PanelKind[] = ["plain", "vent", "notes", "stain"];
const ODD: readonly PanelKind[] = ["poster", "pipe", "lamp", "stencil"];

/** Panel kind for an index. Neighbours draw from two disjoint sets, so a kind never repeats twice in a row. */
export function panelKind(i: number): PanelKind {
  const set = (((i % 2) + 2) % 2 === 0 ? EVEN : ODD);
  return set[Math.floor(hash01(i * 7 + 3) * set.length)] ?? "plain";
}

function base(ctx: Ctx, x0: number, x1: number): void {
  const g = ctx.createLinearGradient(0, TOP, 0, BOTTOM);
  g.addColorStop(0, ROOM.wallTop);
  g.addColorStop(0.18, ROOM.wall);
  g.addColorStop(0.8, ROOM.wall);
  g.addColorStop(1, ROOM.wallLow);
  ctx.fillStyle = g;
  ctx.fillRect(x0, TOP, x1 - x0, BOTTOM - TOP);
}

function panelFrame(ctx: Ctx, x: number, i: number): void {
  const warm = hash01(i * 13 + 1);
  ctx.fillStyle = warm > 0.5 ? `rgba(255,214,150,${(warm - 0.5) * 0.16})` : `rgba(160,220,190,${(0.5 - warm) * 0.12})`;
  ctx.fillRect(x, TOP, PANEL_W, BOTTOM - TOP);
  ctx.fillStyle = ROOM.seam;
  ctx.fillRect(x - 3, TOP, 6, BOTTOM - TOP);
  ctx.fillStyle = ROOM.seamLight;
  ctx.fillRect(x + 3, TOP, 4, BOTTOM - TOP);
  for (let y = TOP + 60; y < BOTTOM; y += 110) {
    ctx.fillStyle = ROOM.rivet;
    ctx.fill(ellipse(x + 20, y, 6, 6));
    ctx.fillStyle = ROOM.seamLight;
    ctx.fill(ellipse(x + 18, y - 2, 2.5, 2.5));
  }
  for (let r = 0; r < ROWS.length - 1; r++) {
    const inset = 34;
    const top = ROWS[r] ?? TOP;
    const bottom = ROWS[r + 1] ?? BOTTOM;
    const bx = x + inset;
    const by = top + inset;
    const bw = PANEL_W - inset * 2;
    const bh = bottom - top - inset * 2;
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fill(roundRect(bx, by, bw, bh, 18));
    ctx.strokeStyle = "rgba(196,160,98,0.32)";
    ctx.lineWidth = 4;
    ctx.stroke(roundRect(bx + 2, by + 2, bw, bh, 18));
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 3;
    ctx.stroke(roundRect(bx - 1, by - 1, bw, bh, 18));
  }
}

function vent(ctx: Ctx, x: number, y: number, w: number, h: number, eyes: boolean): void {
  const glow = ctx.createRadialGradient(x + w / 2, y + h / 2, 10, x + w / 2, y + h / 2, w);
  glow.addColorStop(0, "rgba(255,236,170,0.6)");
  glow.addColorStop(1, "rgba(255,236,170,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x - w / 2, y - h / 2, w * 2, h * 2);
  inked(ctx, roundRect(x, y, w, h, 14), "#e6f6ec", 6);
  ctx.save();
  ctx.clip(roundRect(x + 14, y + 14, w - 28, h - 28, 6));
  ctx.fillStyle = ROOM.glow;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#ffd978";
  ctx.fillRect(x, y + h * 0.55, w, h);
  if (eyes) {
    const ex = x + w / 2;
    const ey = y + h / 2;
    ctx.fillStyle = "#3a2a22";
    ctx.fillRect(ex - 46, ey - 16, 92, 30);
    for (const dx of [-20, 20]) {
      inked(ctx, ellipse(ex + dx, ey, 13, 10), "#ffffff", 3);
      ctx.fillStyle = INK;
      ctx.fill(ellipse(ex + dx - 6, ey + 1, 5, 6));
    }
  }
  for (let sy = y + 18; sy < y + h - 14; sy += 18) {
    if (eyes && sy > y + h / 2 - 24 && sy < y + h / 2 + 14) continue;
    ctx.fillStyle = "#7fb79e";
    ctx.fillRect(x, sy, w, 9);
    ctx.fillStyle = "#c2e6d3";
    ctx.fillRect(x, sy, w, 3);
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke(roundRect(x + 14, y + 14, w - 28, h - 28, 6));
  for (const [sx, sy] of [[x + 8, y + 8], [x + w - 8, y + 8], [x + 8, y + h - 8], [x + w - 8, y + h - 8]] as const) {
    inked(ctx, ellipse(sx, sy, 3.5, 3.5), STEEL.base, 2);
  }
}

function lamp(ctx: Ctx, x: number, y: number): void {
  const pool = ctx.createRadialGradient(x, y + 120, 10, x, y + 160, 260);
  pool.addColorStop(0, "rgba(255,240,190,0.55)");
  pool.addColorStop(1, "rgba(255,240,190,0)");
  ctx.fillStyle = pool;
  ctx.fillRect(x - 280, y - 40, 560, 520);
  inked(ctx, roundRect(x - 30, y - 12, 60, 16, 5), STEEL.shade, 5);
  inked(ctx, ellipse(x, y + 26, 26, 26), "#fff3c4", 5);
  ctx.fillStyle = "#ffffff";
  ctx.fill(ellipse(x - 8, y + 18, 7, 9));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  for (const a of [-0.9, -0.3, 0.3, 0.9]) {
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(a) * 6, y + 4);
    ctx.quadraticCurveTo(x + Math.sin(a) * 40, y + 26, x + Math.sin(a) * 14, y + 52);
    ctx.stroke();
  }
}

function pipeJunction(ctx: Ctx, x: number, y: number, i: number): void {
  shaded(ctx, capsule(x + 30, y, x + 270, y, 18), tone(STEEL, 6), 7, 3);
  shaded(ctx, capsule(x + 150, y, x + 150, y + 200, 16), tone(STEEL, 6), 7, 3);
  const wheel = ellipse(x + 150, y, 34, 34);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 16;
  ctx.stroke(wheel);
  ctx.strokeStyle = CORAL.base;
  ctx.lineWidth = 8;
  ctx.stroke(wheel);
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  for (const a of [0, Math.PI / 2]) {
    ctx.beginPath();
    ctx.moveTo(x + 150 + Math.cos(a) * 30, y + Math.sin(a) * 30);
    ctx.lineTo(x + 150 - Math.cos(a) * 30, y - Math.sin(a) * 30);
    ctx.stroke();
  }
  inked(ctx, ellipse(x + 150, y, 9, 9), GOLD.base, 4);
  const gx = x + 230;
  const gy = y + 70;
  shaded(ctx, capsule(gx, y + 10, gx, gy - 24, 5), tone(STEEL, 2), 4, 0);
  inked(ctx, ellipse(gx, gy, 26, 26), PAPER.base, 6);
  const needle = -2.4 + hash01(i * 5) * 1.8;
  ctx.strokeStyle = CORAL.deep;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(gx + Math.cos(needle) * 18, gy + Math.sin(needle) * 18);
  ctx.stroke();
  ctx.fillStyle = "rgba(120,86,40,0.18)";
  ctx.fill(ellipse(x + 150, y + 230, 40, 8));
}

function stain(ctx: Ctx, x: number, y: number): void {
  ctx.fillStyle = "rgba(180,140,80,0.14)";
  ctx.fill(ellipse(x, y, 60, 26));
  ctx.fill(ellipse(x + 10, y + 50, 12, 46));
  ctx.fillStyle = "rgba(180,140,80,0.2)";
  ctx.fill(ellipse(x + 10, y + 102, 9, 9));
  ctx.strokeStyle = "rgba(196,160,98,0.4)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (const [sx, sy, len] of [[x - 90, y + 300, 50], [x + 40, y + 340, 30], [x - 30, y + 380, 70]] as const) {
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + len, sy - 6);
    ctx.stroke();
  }
}

const NOTE_MARKS: readonly NoteMark[] = ["check", "chart", "gm", "lines", "heart"];
const STENCILS: readonly string[] = ["DEPT 07", "FLOOR 42", "AIR 3B", "KEEP CLEAR"];

/** Window into the office next door: a desk, a screen and a colleague, muted by distance. */
function officeWindow(ctx: Ctx, x: number, y: number, i: number): void {
  const w = 220;
  const h = 170;
  inked(ctx, roundRect(x, y, w, h, 12), "#e6f6ec", 6);
  ctx.save();
  ctx.clip(roundRect(x + 12, y + 12, w - 24, h - 24, 6));
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "#d9efe4");
  g.addColorStop(1, "#bfe0cf");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#a9cdbb";
  ctx.fillRect(x, y + h - 60, w, 60);
  const k = hash01(i * 41);
  const skin = ["#e9c4a6", "#b98a68", "#7d5a42"][Math.floor(k * 3)] ?? "#e9c4a6";
  ctx.fillStyle = "#7fae99";
  ctx.fill(roundRect(x + 60 + k * 40, y + 78, 64, 60, 18));
  ctx.fillStyle = skin;
  ctx.fill(ellipse(x + 92 + k * 40, y + 66, 22, 22));
  ctx.fillStyle = "#5d8a77";
  ctx.fill(ellipse(x + 92 + k * 40, y + 52, 24, 13));
  ctx.fillStyle = "#8fb8a6";
  ctx.fillRect(x + 20, y + 118, w - 40, 14);
  ctx.fillStyle = "#6f9a88";
  ctx.fill(roundRect(x + 140, y + 70, 50, 40, 5));
  ctx.fillStyle = "#c9f2dc";
  ctx.fillRect(x + 146, y + 76, 38, 26);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.moveTo(x + 20, y);
  ctx.lineTo(x + 70, y);
  ctx.lineTo(x + 20, y + h);
  ctx.lineTo(x - 30, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke(roundRect(x + 12, y + 12, w - 24, h - 24, 6));
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 12);
  ctx.lineTo(x + w / 2, y + h - 12);
  ctx.stroke();
}

/** Square access hatch with hazard stripes and a latch. */
function hatch(ctx: Ctx, x: number, y: number): void {
  const p = roundRect(x, y, 150, 150, 14);
  shaded(ctx, p, { ramp: { base: "#f1e3c2", shade: "#e0cda4", deep: "#cdb88a", light: "#fffaf0" }, shade: [6, 8], light: [3, 4] }, 6, 0);
  ctx.save();
  ctx.clip(roundRect(x + 10, y + 120, 130, 20, 4));
  for (let k = -2; k < 10; k++) {
    ctx.fillStyle = k % 2 ? GOLD.base : INK;
    ctx.beginPath();
    ctx.moveTo(x + k * 20, y + 140);
    ctx.lineTo(x + k * 20 + 20, y + 140);
    ctx.lineTo(x + k * 20 + 40, y + 120);
    ctx.lineTo(x + k * 20 + 20, y + 120);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  inked(ctx, roundRect(x + 100, y + 54, 30, 40, 6), STEEL.base, 4);
  for (const [sx, sy] of [[x + 14, y + 14], [x + 136, y + 14], [x + 14, y + 106], [x + 136, y + 106]] as const) inked(ctx, ellipse(sx, sy, 4, 4), STEEL.shade, 2);
}

function pinboard(ctx: Ctx, x: number, y: number, i: number): void {
  const p = roundRect(x, y, 220, 160, 10);
  shaded(ctx, p, { ramp: { base: "#d9a46a", shade: "#c48d52", deep: "#a8743e", light: "#ecc08e" }, shade: [5, 6], light: [3, 3] }, 6, 0);
  inked(ctx, roundRect(x + 10, y + 10, 200, 140, 6), "#e3b27a", 0);
  for (let k = 0; k < 4; k++) {
    const color = (["gold", "mint", "coral"] as const)[(i + k) % 3] ?? "gold";
    drawStickyNote(ctx, { x: x + 44 + (k % 2) * 110 + hash01(i + k) * 20, y: y + 46 + Math.floor(k / 2) * 70, scale: 0.62, angle: (hash01(i * 3 + k) - 0.5) * 0.5, color, mark: NOTE_MARKS[(i + k) % NOTE_MARKS.length] ?? "check" });
  }
}

type Slot = "top" | "mid" | "low";
const SLOT_Y: Readonly<Record<Slot, number>> = { top: TOP + 110, mid: ROWS[1] + 250, low: ROWS[2] + 80 };
const SLOT_SCALE: Readonly<Record<Slot, number>> = { top: 1, mid: 1.25, low: 1 };

/** Service ladder bolted along the whole middle row. */
function ladder(ctx: Ctx, x: number): void {
  const y0 = ROWS[1] + 30;
  const y1 = ROWS[2] - 30;
  for (const rx of [x + 100, x + 200]) shaded(ctx, capsule(rx, y0, rx, y1, 9), tone(STEEL, 4), 6, 0);
  for (let y = y0 + 40; y < y1 - 20; y += 56) shaded(ctx, capsule(x + 100, y, x + 200, y, 6), tone(STEEL, 3), 5, 0);
  inked(ctx, roundRect(x + 108, y0 + 120, 84, 36, 5), GOLD.base, 4);
  label(ctx, "STAFF", x + 150, y0 + 145, { size: 16, color: INK, tracking: 2 });
}

/** The brand baton painted big on the wall, faded, with a stencilled name. */
function mural(ctx: Ctx, x: number): void {
  ctx.save();
  ctx.globalAlpha = 0.3;
  drawBaton(ctx, { x: x + 150, y: ROWS[1] + 330, angle: -1.05, length: 380, line: 7, gloss: 0.2 });
  ctx.globalAlpha = 0.3;
  label(ctx, "BATON CORP.", x + 150, ROWS[2] - 60, { size: 34, color: PANEL.deep, tracking: 4 });
  ctx.restore();
}

function extinguisher(ctx: Ctx, x: number, y: number): void {
  ctx.fillStyle = "rgba(120,86,40,0.18)";
  ctx.fill(ellipse(x + 8, y + 150, 40, 9));
  shaded(ctx, roundRect(x - 30, y + 20, 60, 130, 26), { ramp: CORAL, shade: [10, 4], deep: [4, 2], light: [-6, -2] }, 7, 0);
  inked(ctx, roundRect(x - 20, y + 60, 40, 46, 4), PAPER.base, 4);
  label(ctx, "FIRE", x, y + 90, { size: 13, color: CORAL.deep });
  inked(ctx, roundRect(x - 14, y, 28, 24, 5), INK, 0);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + 10, y + 8);
  ctx.quadraticCurveTo(x + 60, y + 20, x + 44, y + 90);
  ctx.stroke();
}

function feature(ctx: Ctx, x0: number, i: number, kind: PanelKind, slot: Slot): void {
  const k = SLOT_SCALE[slot];
  ctx.save();
  ctx.translate(x0 + PANEL_W / 2, SLOT_Y[slot]);
  ctx.scale(k, k);
  ctx.translate(-(x0 + PANEL_W / 2), -SLOT_Y[slot]);
  featureAt(ctx, x0, i, kind, slot);
  ctx.restore();
}

function featureAt(ctx: Ctx, x: number, i: number, kind: PanelKind, slot: Slot): void {
  const h = hash01(i * 31 + 17);
  const cx = x + PANEL_W / 2;
  const y = SLOT_Y[slot];
  switch (kind) {
    case "vent":
      vent(ctx, x + 50, y, 200, 130, hash01(i * 3) > 0.7);
      break;
    case "poster":
      if (h < 0.4) drawForecastBoard(ctx, { x: cx, y: y + 170, easel: false, scale: 0.95, angle: 0.02 });
      else if (h < 0.7) {
        ctx.save();
        ctx.translate(cx - 50, y);
        ctx.rotate(0.05);
        inked(ctx, roundRect(0, 0, 100, 128, 8), GOLD.base, 6);
        inked(ctx, roundRect(12, 12, 76, 84, 4), "#fdf3d6", 4);
        drawBadge(ctx, { x: 50, y: 20, scale: 0.9 });
        label(ctx, "EMPLOYEE", 50, 110, { size: 11, color: INK });
        label(ctx, "OF THE MONTH", 50, 122, { size: 11, color: INK });
        ctx.restore();
      } else officeWindow(ctx, x + 40, y, i);
      break;
    case "pipe":
      pipeJunction(ctx, x, y + 60, i);
      break;
    case "lamp":
      if (slot === "top") lamp(ctx, cx, TOP + 92);
      else drawClock(ctx, { x: cx, y: y + 80, scale: 1.1, hours: 9 + hash01(i) * 3 });
      break;
    case "notes":
      pinboard(ctx, x + 40, y, i);
      break;
    case "stencil":
      if (h > 0.5) drawArrowSign(ctx, { x: x + 20, y: y + 30, scale: 0.9, lines: ["BOARDROOM", "42 FLOORS"] });
      else {
        ctx.save();
        ctx.globalAlpha = 0.45;
        label(ctx, STENCILS[i & 3] ?? "DEPT 07", cx, y + 90, { size: 48, color: PANEL.deep, tracking: 6 });
        ctx.restore();
      }
      break;
    case "stain":
      stain(ctx, cx, y);
      break;
    case "plain":
      if (slot === "low") extinguisher(ctx, cx, y);
      else hatch(ctx, x + 75, y + 20);
      break;
  }
}

/** Small finishing touch for the slot left empty: a sticker, a gauge sign, scuffs. */
function touch(ctx: Ctx, x: number, i: number, slot: Slot): void {
  const y = SLOT_Y[slot] + 40;
  const k = hash01(i * 71 + slot.length);
  if (k < 0.3) {
    drawStickyNote(ctx, { x: x + 90 + k * 120, y: y + 30, scale: 0.8, angle: (k - 0.15) * 1.2, color: k < 0.15 ? "mint" : "coral", mark: NOTE_MARKS[i % NOTE_MARKS.length] ?? "check" });
  } else if (k < 0.55) {
    inked(ctx, roundRect(x + 70, y, 160, 44, 8), FRAME_CREAM, 4);
    label(ctx, ["NO RUNNING", "AUTHORIZED ONLY", "PASS IT ON", "MIND THE GAP"][i & 3] ?? "PASS IT ON", x + 150, y + 29, { size: 15, color: CORAL.deep, tracking: 1 });
  } else if (k < 0.75) {
    ctx.strokeStyle = "rgba(196,160,98,0.45)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (let n = 0; n < 4; n++) {
      ctx.beginPath();
      ctx.moveTo(x + 60 + n * 40, y + 20 + hash01(i + n) * 60);
      ctx.lineTo(x + 100 + n * 40, y + 14 + hash01(i + n) * 60);
      ctx.stroke();
    }
  } else {
    for (let n = 0; n < 3; n++) inked(ctx, ellipse(x + 110 + n * 40, y + 40, 7, 7), STEEL.base, 3);
  }
}

const MAINS: readonly PanelKind[] = ["vent", "poster", "pipe", "notes", "stencil", "plain", "poster", "notes"];

function decorate(ctx: Ctx, x: number, i: number): void {
  const kind = panelKind(i);
  const slots: readonly Slot[] = ["top", "mid", "low"];
  const tall = hash01(i * 97 + 4);
  if (tall < 0.14) ladder(ctx, x);
  else if (tall < 0.24) mural(ctx, x);
  const main = tall < 0.24 ? (hash01(i * 19) > 0.5 ? "top" : "low") : (slots[Math.floor(hash01(i * 19) * 3)] ?? "mid");
  const used = new Set<Slot>(tall < 0.24 ? ["mid"] : []);
  if (kind === "lamp" && !used.has("top")) {
    feature(ctx, x, i, "lamp", "top");
    used.add("top");
  } else if (kind === "stain" || kind === "lamp") {
    stain(ctx, x + PANEL_W / 2, SLOT_Y.top + 40);
  } else if (!used.has(main)) {
    feature(ctx, x, i, kind, main);
    used.add(main);
  }
  const free = slots.filter((s) => !used.has(s));
  const second = free[Math.floor(hash01(i * 23) * free.length)] ?? "low";
  const extra = MAINS[Math.floor(hash01(i * 57 + 9) * MAINS.length)] ?? "plain";
  feature(ctx, x, i, extra === kind ? "plain" : extra, second);
  const third = free.find((s) => s !== second);
  if (third) touch(ctx, x, i, third);
}

function cables(ctx: Ctx, x0: number, x1: number): void {
  const y0 = TOP + 6;
  const colors = [CORAL.base, GOLD.base, BRAND.baton, "#f6efe0"];
  const span = 360;
  const first = Math.floor(x0 / span) - 1;
  const last = Math.floor(x1 / span) + 1;
  colors.forEach((c, i) => {
    ctx.beginPath();
    for (let k = first; k <= last; k++) {
      const x = k * span;
      const y = y0 + i * 13;
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + span / 2, y + 34 + i * 4 + hash01(k) * 10, x + span, y);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.strokeStyle = c;
    ctx.lineWidth = 8;
    ctx.stroke();
  });
  for (let k = first; k <= last; k++) inked(ctx, roundRect(k * span - 9, y0 - 10, 18, 58, 5), "#f6efe0", 4);
}

function lowPipe(ctx: Ctx, x0: number, x1: number): void {
  const y = BOTTOM - 70;
  ctx.fillStyle = "rgba(120,86,40,0.16)";
  ctx.fillRect(x0, y + 16, x1 - x0, 16);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 34;
  ctx.beginPath();
  ctx.moveTo(x0 - 20, y);
  ctx.lineTo(x1 + 20, y);
  ctx.stroke();
  ctx.strokeStyle = PANEL.shade;
  ctx.lineWidth = 22;
  ctx.stroke();
  ctx.strokeStyle = PANEL.light;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x0 - 20, y - 5);
  ctx.lineTo(x1 + 20, y - 5);
  ctx.stroke();
  for (const i of itemsInRange(x0, x1, 450)) inked(ctx, roundRect(i * 450 - 10, y - 20, 20, 40, 5), STEEL.base, 4);
}

function ambient(ctx: Ctx, x0: number, x1: number): void {
  for (const y of [ROWS[1], ROWS[2]]) {
    ctx.fillStyle = ROOM.seam;
    ctx.fillRect(x0, y - 3, x1 - x0, 6);
    ctx.fillStyle = ROOM.seamLight;
    ctx.fillRect(x0, y + 3, x1 - x0, 4);
  }
  const ao = ctx.createLinearGradient(0, TOP, 0, TOP + 170);
  ao.addColorStop(0, "rgba(120,86,40,0.24)");
  ao.addColorStop(1, "rgba(120,86,40,0)");
  ctx.fillStyle = ao;
  ctx.fillRect(x0, TOP, x1 - x0, 170);
  const aoLow = ctx.createLinearGradient(0, BOTTOM, 0, BOTTOM - 130);
  aoLow.addColorStop(0, "rgba(120,86,40,0.18)");
  aoLow.addColorStop(1, "rgba(120,86,40,0)");
  ctx.fillStyle = aoLow;
  ctx.fillRect(x0, BOTTOM - 130, x1 - x0, 130);
}

/** Paints the back wall between wall coordinates x0 and x1. */
export function paintDuctWall(ctx: Ctx, x0: number, x1: number): void {
  base(ctx, x0, x1);
  const panels = itemsInRange(x0, x1, PANEL_W);
  for (const i of panels) panelFrame(ctx, i * PANEL_W, i);
  ambient(ctx, x0, x1);
  for (const i of panels) decorate(ctx, i * PANEL_W, i);
  lowPipe(ctx, x0, x1);
  cables(ctx, x0, x1);
}
