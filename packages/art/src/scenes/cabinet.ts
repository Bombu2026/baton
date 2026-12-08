// Stack Ranking: HR's filing cabinet seen from the front. The grid is a wall of recessed
// card slots in a steel-and-mint cabinet; the HR office shows around it. Painted once.

import { CABINET, CORAL, FRAME, GOLD, PANEL, ROOM, STEEL, WOOD } from "../palette";
import { hash01 } from "../geom";
import { ellipse, inked, label, roundRect, shaded, tone, type Ctx } from "../kit";
import { drawBaton } from "../baton";
import { drawClock, drawFolder, drawPlant } from "../props";
import { blitStatic, paintStatic, type CacheOptions, type StaticLayer } from "./cache";

const W = 1080;
const H = 1920;

export interface CabinetLayout {
  /** Top-left corner of the grid and its size, art units. */
  readonly x: number;
  readonly y: number;
  readonly cols: number;
  readonly rows: number;
  readonly cell: number;
}

export const CABINET_DEFAULT: CabinetLayout = Object.freeze({ x: 108, y: 312, cols: 8, rows: 14, cell: 108 });

function wallpaper(ctx: Ctx): void {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, ROOM.wallCool);
  g.addColorStop(1, ROOM.wallWarm);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(26,115,67,0.08)";
  ctx.lineWidth = 3;
  for (let x = -H; x < W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + H, H);
    ctx.moveTo(x + H, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  ctx.fillStyle = PANEL.base;
  ctx.fillRect(0, H - 320, W, 320);
  inked(ctx, roundRect(-10, H - 330, W + 20, 20, 6), FRAME.base, 6);
}

function shelf(ctx: Ctx, x: number, y: number, w: number, seed: number): void {
  let bx = x + 8;
  let k = 0;
  while (bx < x + w - 30) {
    const bw = 22 + hash01(seed + k) * 14;
    const bh = 70 + hash01(seed * 3 + k) * 30;
    const colors = [CORAL, GOLD, PANEL, CABINET];
    const ramp = colors[Math.floor(hash01(seed * 7 + k) * colors.length)] ?? PANEL;
    shaded(ctx, roundRect(bx, y - bh, bw, bh, 3), tone(ramp, 3), 4, 0);
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillRect(bx + 5, y - bh + 14, bw - 10, 12);
    bx += bw + 3;
    k++;
  }
  shaded(ctx, roundRect(x, y, w, 16, 4), tone(WOOD, 4), 5, 0);
}

function cabinetBody(ctx: Ctx, L: CabinetLayout): void {
  const gw = L.cols * L.cell;
  const gh = L.rows * L.cell;
  const m = 30;
  const x0 = L.x - m;
  const y0 = L.y - m - 70;
  const w = gw + m * 2;
  const h = gh + m * 2 + 70;
  ctx.fillStyle = "rgba(10,28,21,0.2)";
  ctx.fill(roundRect(x0 + 20, y0 + 24, w, h, 18));
  const body = roundRect(x0, y0, w, h, 18);
  shaded(ctx, body, { ramp: CABINET, shade: [14, 10], deep: [5, 4], light: [-7, -6] }, 10, 0);
  const crown = roundRect(x0 - 16, y0 - 12, w + 32, 64, 14);
  shaded(ctx, crown, tone(PANEL, 8), 9, 0);
  inked(ctx, roundRect(L.x + gw / 2 - 210, y0 - 2, 420, 44, 10), FRAME.base, 5);
  label(ctx, "HUMAN RESOURCES", L.x + gw / 2, y0 + 30, { size: 26, color: PANEL.deep, tracking: 4 });
  for (const sx of [x0 + 30, x0 + w - 30]) inked(ctx, ellipse(sx, y0 + 20, 8, 8), GOLD.base, 4);
  const well = roundRect(L.x - 8, L.y - 8, gw + 16, gh + 16, 10);
  inked(ctx, well, "#2b4a40", 8);
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const cx = L.x + c * L.cell;
      const cy = L.y + r * L.cell;
      const slot = roundRect(cx + 4, cy + 4, L.cell - 8, L.cell - 8, 8);
      ctx.fillStyle = r % 2 ? "#dfe9e3" : "#e8f0ea";
      ctx.fill(slot);
      ctx.fillStyle = "rgba(10,28,21,0.10)";
      ctx.fillRect(cx + 4, cy + 4, L.cell - 8, 10);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(cx + 4, cy + L.cell - 10, L.cell - 8, 4);
      ctx.fillStyle = "rgba(10,28,21,0.06)";
      ctx.fill(roundRect(cx + L.cell / 2 - 12, cy + 16, 24, 6, 3));
    }
  }
  for (let r = 0; r < L.rows; r++) {
    const cy = L.y + r * L.cell + L.cell / 2;
    for (const hx of [L.x - 20, L.x + gw + 20]) inked(ctx, roundRect(hx - 6, cy - 16, 12, 32, 6), STEEL.base, 3);
  }
  for (const [fx] of [[x0 + 40], [x0 + w - 70]] as const) inked(ctx, roundRect(fx, y0 + h - 4, 30, 26, 6), STEEL.deep, 5);
  const quarter = ["Q1", "Q2", "Q3", "Q4"];
  for (let q = 0; q < 4; q++) {
    const y = L.y + (gh * (q + 0.5)) / 4;
    inked(ctx, roundRect(x0 - 2, y - 20, 26, 40, 6), CORAL.base, 4);
    ctx.save();
    ctx.translate(x0 + 11, y);
    ctx.rotate(-Math.PI / 2);
    label(ctx, quarter[q] ?? "", 0, 6, { size: 15, color: "#ffffff" });
    ctx.restore();
  }
}

function paintOffice(ctx: Ctx, L: CabinetLayout): void {
  wallpaper(ctx);
  const gw = L.cols * L.cell;
  shelf(ctx, -20, L.y + 300, L.x - 30, 3);
  shelf(ctx, L.x + gw + 50, L.y + 520, W - L.x - gw - 30, 7);
  drawClock(ctx, { x: W - 60, y: L.y + 120, scale: 0.7 });
  inked(ctx, roundRect(-30, L.y + 620, L.x - 10, 160, 8), GOLD.base, 6);
  inked(ctx, roundRect(-20, L.y + 632, L.x - 30, 136, 4), "#fdf3d6", 4);
  drawBaton(ctx, { x: (L.x - 50) / 2, y: L.y + 700, angle: -1.2, length: 90, line: 3 });
  cabinetBody(ctx, L);
  const top = L.y - 30 - 70 - 12;
  drawPlant(ctx, { x: L.x + gw - 40, y: top + 4, scale: 0.8 });
  drawFolder(ctx, { x: L.x + 90, y: top - 26, scale: 0.7, angle: -0.06, label: "RANKING" });
  ctx.fillStyle = "rgba(10,28,21,0.1)";
  ctx.fill(ellipse(W / 2, H - 20, 520, 40));
}

export interface CabinetScene {
  drawBack(ctx: Ctx): void;
  readonly layout: CabinetLayout;
}

export function createCabinetScene(o: CacheOptions, layout: CabinetLayout = CABINET_DEFAULT): CabinetScene {
  let office: StaticLayer | null = null;
  return {
    layout,
    drawBack(ctx) {
      office ??= paintStatic(o, 0, 0, W, H, (c) => paintOffice(c, layout));
      blitStatic(ctx, office);
    },
  };
}

