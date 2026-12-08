import {
  CABINET,
  CORAL,
  drawPaperBall,
  drawStickyNote,
  ellipse,
  FRAME,
  GOLD,
  inked,
  INK,
  label,
  PANEL,
  ROOM,
  roundRect,
  shaded,
  STEEL,
  tone,
  WOOD,
  type Ctx,
} from "@baton/art";
import {
  ART_H,
  ART_W,
  CAB_BOTTOM,
  CAB_TOP,
  CAB_W,
  CAB_X,
  CELL,
  FLOOR_Y,
  GRID_BOTTOM,
  GRID_H,
  GRID_W,
  GRID_X,
  GRID_Y,
  RAIL,
  SIDE_CX,
  SIDE_X,
} from "./render-layout";
import { COLS, ROWS } from "./rules-board";

// The HR office, painted once into a cache: wallpaper, carpet, the filing cabinet with its
// drawers, label holders and pulls, and the wall decor around it.

export const WELL = Object.freeze({
  rim: "#163328",
  board: "#2c5d4d",
  boardLow: "#275545",
  hole: "#173a2e",
  holeLip: "#3d7563",
  shelf: "#24503f",
  shadow: "#1f4639",
  ghostRim: "#8af0b4",
  ghostFill: "#3b7563",
  beam: "rgba(138,240,180,0.16)",
});
const PATTERN = "rgba(26,115,67,0.07)";
const PATTERN_STEP = 64;
const CARPET = "#86c9ab";
const CARPET_DEEP = "#6fb394";

function wall(ctx: Ctx): void {
  const g = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
  g.addColorStop(0, ROOM.wallCool);
  g.addColorStop(1, ROOM.wallWarm);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ART_W, FLOOR_Y);
  ctx.strokeStyle = PATTERN;
  ctx.lineWidth = 3;
  for (let x = -ART_H; x < ART_W; x += PATTERN_STEP) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + FLOOR_Y, FLOOR_Y);
    ctx.moveTo(x + FLOOR_Y, 0);
    ctx.lineTo(x, FLOOR_Y);
    ctx.stroke();
  }
  const wainscot = FLOOR_Y - 360;
  ctx.fillStyle = "#cfe8da";
  ctx.fillRect(0, wainscot, ART_W, FLOOR_Y - wainscot);
  ctx.fillStyle = "rgba(10,28,21,0.05)";
  for (let x = 0; x < ART_W; x += 48) ctx.fillRect(x, wainscot, 4, FLOOR_Y - wainscot);
  inked(ctx, roundRect(-10, wainscot - 14, ART_W + 20, 22, 6), FRAME.base, 5);
}

function floor(ctx: Ctx): void {
  ctx.fillStyle = CARPET;
  ctx.fillRect(0, FLOOR_Y, ART_W, ART_H - FLOOR_Y);
  ctx.fillStyle = CARPET_DEEP;
  for (let y = FLOOR_Y + 30; y < ART_H; y += 34) ctx.fillRect(0, y, ART_W, 4);
  inked(ctx, roundRect(-10, FLOOR_Y - 18, ART_W + 20, 26, 4), FRAME.shade, 6);
}

function poster(ctx: Ctx, cx: number, top: number): void {
  inked(ctx, roundRect(cx - 92, top, 184, 250, 10), GOLD.base, 7);
  inked(ctx, roundRect(cx - 78, top + 14, 156, 222, 6), FRAME.light, 4);
  label(ctx, "RANK", cx, top + 58, { size: 36, color: PANEL.deep, tracking: 2 });
  label(ctx, "& FILE", cx, top + 94, { size: 28, color: PANEL.deep, tracking: 1 });
  const bars = [30, 50, 72, 96];
  bars.forEach((h, i) => inked(ctx, roundRect(cx - 62 + i * 32, top + 220 - h, 24, h, 4), i === 3 ? CORAL.base : PANEL.light, 4));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 70, top + 221);
  ctx.lineTo(cx + 70, top + 221);
  ctx.stroke();
}

function sideDecor(ctx: Ctx): void {
  poster(ctx, SIDE_CX, 830);
  drawStickyNote(ctx, { x: SIDE_CX + 64, y: 1110, scale: 0.62, angle: 0.12, color: "coral", mark: "heart" });
  drawStickyNote(ctx, { x: SIDE_CX - 58, y: 1138, scale: 0.56, angle: -0.1, color: "gold", mark: "check" });
  drawPaperBall(ctx, { x: SIDE_X + 190, y: FLOOR_Y + 40, scale: 0.75 });
  drawPaperBall(ctx, { x: 70, y: ART_H - 60, scale: 0.7 });
}

function crown(ctx: Ctx): void {
  const plate = roundRect(CAB_X - 12, CAB_TOP - 6, CAB_W + 24, 86, 18);
  shaded(ctx, plate, tone(PANEL, 9), 10, 0);
  const mid = CAB_X + CAB_W / 2;
  inked(ctx, roundRect(mid - 236, CAB_TOP + 12, 472, 50, 12), FRAME.base, 6);
  label(ctx, "HUMAN RESOURCES", mid, CAB_TOP + 48, { size: 30, color: PANEL.deep, tracking: 5 });
  for (const sx of [CAB_X + 26, CAB_X + CAB_W - 26]) inked(ctx, ellipse(sx, CAB_TOP + 36, 9, 9), GOLD.base, 4);
}

function rails(ctx: Ctx): void {
  for (let r = 0; r < ROWS; r++) {
    const cy = GRID_Y + r * CELL + CELL / 2;
    const holder = roundRect(CAB_X + 5, cy - 24, RAIL - 6, 48, 5);
    inked(ctx, holder, GOLD.base, 3);
    ctx.fillStyle = FRAME.light;
    ctx.fill(roundRect(CAB_X + 9, cy - 18, RAIL - 14, 36, 3));
    ctx.fillStyle = "rgba(10,28,21,0.35)";
    ctx.fillRect(CAB_X + 12, cy - 8, RAIL - 20, 3);
    ctx.fillRect(CAB_X + 12, cy + 2, RAIL - 24, 3);
    const px = GRID_X + GRID_W + RAIL / 2 + 2;
    shaded(ctx, roundRect(px - 7, cy - 22, 14, 44, 7), tone(STEEL, 4), 4, 2);
  }
}

// The back of the cabinet is a green pegboard: one peg hole per slot, so the grid reads
// without a single line, and white batons stand out on it.
function well(ctx: Ctx): void {
  inked(ctx, roundRect(GRID_X - 12, GRID_Y - 12, GRID_W + 24, GRID_H + 24, 16), WELL.rim, 8);
  const g = ctx.createLinearGradient(0, GRID_Y, 0, GRID_Y + GRID_H);
  g.addColorStop(0, WELL.board);
  g.addColorStop(1, WELL.boardLow);
  ctx.fillStyle = g;
  ctx.fillRect(GRID_X, GRID_Y, GRID_W, GRID_H);
  for (let r = 0; r < ROWS; r++) {
    const y = GRID_Y + r * CELL;
    if (r > 0) {
      ctx.fillStyle = "rgba(10,28,21,0.10)";
      ctx.fillRect(GRID_X, y - 1, GRID_W, 3);
    }
    for (let c = 0; c < COLS; c++) {
      const cx = GRID_X + c * CELL + CELL / 2;
      const cy = y + CELL / 2;
      ctx.fillStyle = WELL.holeLip;
      ctx.fill(ellipse(cx, cy + 3, 8, 8));
      ctx.fillStyle = WELL.hole;
      ctx.fill(ellipse(cx, cy, 8, 8));
    }
  }
  const shade = ctx.createLinearGradient(0, GRID_Y, 0, GRID_Y + 110);
  shade.addColorStop(0, "rgba(10,28,21,0.35)");
  shade.addColorStop(1, "rgba(10,28,21,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(GRID_X, GRID_Y, GRID_W, 110);
  const side = ctx.createLinearGradient(GRID_X, 0, GRID_X + 40, 0);
  side.addColorStop(0, "rgba(10,28,21,0.25)");
  side.addColorStop(1, "rgba(10,28,21,0)");
  ctx.fillStyle = side;
  ctx.fillRect(GRID_X, GRID_Y, 40, GRID_H);
}

function base(ctx: Ctx): void {
  const plinth = roundRect(CAB_X + 14, GRID_BOTTOM + 16, CAB_W - 28, 30, 8);
  shaded(ctx, plinth, tone(CABINET, 6), 6, 2);
  label(ctx, "RANK & FILE  ·  EST. Q1", CAB_X + CAB_W / 2, GRID_BOTTOM + 39, { size: 18, color: "#6f8f81", tracking: 4 });
  for (const fx of [CAB_X + 40, CAB_X + CAB_W - 76]) inked(ctx, roundRect(fx, CAB_BOTTOM - 6, 36, 30, 8), STEEL.deep, 5);
}

function cabinet(ctx: Ctx): void {
  const body = roundRect(CAB_X, CAB_TOP, CAB_W, CAB_BOTTOM - CAB_TOP, 24);
  shaded(ctx, body, { ramp: CABINET, shade: [14, 10], deep: [5, 4], light: [-8, -6] }, 11, 0);
  crown(ctx);
  rails(ctx);
  well(ctx);
  base(ctx);
}

function trayShelf(ctx: Ctx, cx: number, y: number): void {
  shaded(ctx, roundRect(cx - 100, y + 214, 200, 22, 6), tone(WOOD, 4), 6, 2);
  for (const bx of [cx - 70, cx + 70]) inked(ctx, roundRect(bx - 8, y + 232, 16, 30, 4), WOOD.deep, 4);
}

/** The room around the cabinet. Drawn in art units. */
export function paintRoom(ctx: Ctx): void {
  wall(ctx);
  floor(ctx);
  trayShelf(ctx, SIDE_CX, 214);
  sideDecor(ctx);
}

export function paintCabinetShadow(ctx: Ctx): void {
  ctx.fillStyle = "rgba(10,28,21,0.22)";
  ctx.fill(ellipse(CAB_X + CAB_W / 2 + 16, FLOOR_Y + 4, CAB_W / 2 + 30, 26));
}

/** The filing cabinet itself, its own layer so that it can fall over. */
export function paintCabinet(ctx: Ctx): void {
  cabinet(ctx);
}

/** Art-space box of the cabinet layer. */
export const CABINET_BOX = Object.freeze({ x: CAB_X - 24, y: CAB_TOP - 24, w: CAB_W + 48, h: CAB_BOTTOM + 48 - (CAB_TOP - 24) });
