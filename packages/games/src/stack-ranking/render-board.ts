import {
  CABINET,
  FRAME,
  GOLD,
  inked,
  label,
  PANEL,
  roundRect,
  shaded,
  STEEL,
  tone,
  type CanvasFactory,
  type Ctx,
  type LayerCanvas,
} from "@baton/art";
import { drawRods, fillRods, type Rod } from "./render-baton";
import { CELL, cellX, cellY, GRID_H, GRID_W, GRID_X, GRID_Y, RAIL } from "./render-layout";
import { boardRods, pieceRods } from "./render-pieces";
import { WELL } from "./render-scene";
import { backOut, CLEAR_MS, cubicIn, cubicOut, FLASH_MS, SLAM_MS, SPAWN_MS, type StackView } from "./render-track";
import { dropDistance, ROWS } from "./rules-board";
import { pieceBox } from "./rules-pieces";
import { gravityInterval, type StackState } from "./rules";

const M = 14;
const SHADOW_DX = 7;
const SHADOW_DY = 10;
const BOUNCE_MS = 170;
const BOUNCE_PX = 8;
const LAND_FLASH_MS = 170;
const DRAWER_IN_MS = 80;

/** Cached picture of the filed batons, repainted only when the displayed board changes. */
export class BoardLayer {
  private canvas: LayerCanvas | null = null;
  private version = -1;
  private ratio = 0;

  constructor(private readonly factory: CanvasFactory | null) {}

  draw(ctx: Ctx, view: StackView, ratio: number): void {
    const dy = boardBounce(view);
    if (this.factory === null) {
      paintBoard(ctx, boardRods(view.board, view.mats), 0, dy);
      return;
    }
    if (this.canvas === null || this.version !== view.version || this.ratio !== ratio) this.repaint(view, ratio);
    const layer = this.canvas!;
    const clear = view.clear;
    const t = clear === null ? CLEAR_MS : view.now - clear.at;
    if (clear === null || t >= CLEAR_MS) {
      ctx.drawImage(layer, GRID_X - M, GRID_Y - M + dy, GRID_W + 2 * M, GRID_H + 2 * M);
      return;
    }
    const fall = t < SLAM_MS ? 1 : 1 - settle((t - SLAM_MS) / (CLEAR_MS - SLAM_MS));
    for (let r = 0; r < ROWS; r++) {
      const top = r === 0 ? 0 : M + r * CELL;
      const bottom = r === ROWS - 1 ? GRID_H + 2 * M : M + (r + 1) * CELL;
      const shift = (clear.shifts[r] ?? 0) * CELL * fall;
      ctx.drawImage(layer, 0, top * ratio, layer.width, (bottom - top) * ratio, GRID_X - M, GRID_Y - M + top - shift + dy, GRID_W + 2 * M, bottom - top);
    }
  }

  private repaint(view: StackView, ratio: number): void {
    const w = Math.ceil((GRID_W + 2 * M) * ratio);
    const h = Math.ceil((GRID_H + 2 * M) * ratio);
    if (this.canvas === null || this.canvas.width !== w || this.canvas.height !== h) this.canvas = this.factory!(w, h);
    const out = this.canvas.getContext("2d") as Ctx;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.clearRect(0, 0, w, h);
    out.scale(ratio, ratio);
    out.translate(M - GRID_X, M - GRID_Y);
    paintBoard(out, boardRods(view.board, view.mats), 0, 0);
    this.version = view.version;
    this.ratio = ratio;
  }
}

/** Filed batons with the shadow they cast on the pegboard. */
function paintBoard(ctx: Ctx, rods: readonly Rod[], dx: number, dy: number): void {
  if (rods.length === 0) return;
  fillRods(ctx, rods, { x: GRID_X + dx + SHADOW_DX, y: GRID_Y + dy + SHADOW_DY, size: CELL }, WELL.shadow);
  drawRods(ctx, rods, { x: GRID_X + dx, y: GRID_Y + dy, size: CELL });
}

/** True when the board sits still: no landing bounce and no filing under way. */
export function boardStill(view: StackView): boolean {
  return boardBounce(view) === 0 && (view.clear === null || view.now - view.clear.at >= CLEAR_MS);
}

const settle = (t: number): number => (t >= 1 ? 1 : t < 0.75 ? cubicIn(t / 0.75) : 1 - 0.06 * Math.sin(((t - 0.75) / 0.25) * Math.PI));

function boardBounce(view: StackView): number {
  const l = view.landing;
  if (l === null || !l.drop) return 0;
  const t = (view.now - l.at) / BOUNCE_MS;
  if (t < 0 || t >= 1) return 0;
  const k = Math.min(1, 0.35 + l.distance / 10);
  return BOUNCE_PX * k * Math.sin(t * Math.PI) * (1 - t);
}

/** Landing preview: the silhouette of the baton, rimmed in mint, where it will rest. */
function drawGhost(ctx: Ctx, rods: readonly Rod[], pulse: number): void {
  const style = { x: GRID_X, y: GRID_Y, size: CELL };
  ctx.save();
  ctx.globalAlpha = 0.75 + 0.25 * pulse;
  drawRods(ctx, rods, { ...style, silhouette: WELL.ghostRim, rim: 0.75 });
  ctx.globalAlpha = 1;
  fillRods(ctx, rods, style, WELL.ghostFill);
  ctx.restore();
}

/** Soft beams from the piece down to its landing row: where it goes, at a glance. */
function drawGuide(ctx: Ctx, rods: readonly Rod[], topRow: number, drop: number): void {
  const bottom = new Map<number, number>();
  for (const c of rods) bottom.set(c.col, Math.max(bottom.get(c.col) ?? -1, c.row));
  const first = Math.min(...rods.map((c) => c.row));
  ctx.save();
  for (const [col, row] of bottom) {
    const y0 = cellY(topRow + (row - first) + 1);
    const y1 = cellY(row + drop);
    if (y1 <= y0 + 2) continue;
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, WELL.beam);
    g.addColorStop(1, "rgba(138,240,180,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cellX(col) + 14, y0, CELL - 28, y1 - y0);
  }
  ctx.restore();
}

const busy = (view: StackView): boolean => view.pending !== null || (view.clear !== null && view.now - view.clear.at < CLEAR_MS);

export function drawActive(ctx: Ctx, view: StackView, state: StackState, alpha: number): void {
  const p = state.piece;
  if (p === null || state.over) return;
  const drop = dropDistance(state.board, p);
  const pulse = 0.5 + 0.5 * Math.sin(view.now / 160);
  const vx = view.visualX(state);
  const vy = view.visualY(state);
  if (drop > 0 && !busy(view)) {
    drawGuide(ctx, pieceRods(p), vy, drop);
    drawGhost(ctx, pieceRods({ ...p, y: p.y + drop }), pulse);
  }
  const box = pieceBox(p.kind);
  const spawn = Math.min(1, (view.now - view.spawnAt) / SPAWN_MS);
  const grow = spawn >= 1 ? 1 : 0.55 + 0.45 * backOut(spawn, 2.4);
  const resting = drop === 0 ? Math.min(1, (state.fallTimer + alpha) / gravityInterval(state.tick)) : 0;
  const squashY = 1 - 0.07 * resting * resting;
  const nudge = view.blockedOffset();
  const cx = cellX(vx + box / 2) + nudge;
  const cy = cellY(vy + box / 2);
  ctx.save();
  ctx.translate(cx, cy + (CELL * box * (1 - squashY)) / 2);
  ctx.rotate(view.turnAngle());
  ctx.scale(grow * (2 - squashY), grow * squashY);
  ctx.translate(-cx, -cy);
  drawRods(ctx, pieceRods({ ...p, x: 0, y: 0 }), { x: cellX(vx) + nudge, y: cellY(vy), size: CELL, flash: resting > 0.6 ? (resting - 0.6) * 0.6 * pulse : 0 });
  ctx.restore();
}

/** The piece that was just dropped, on its way down, with a speed smear behind it. */
export function drawFalling(ctx: Ctx, view: StackView): void {
  const p = view.pending;
  if (p === null) return;
  const f = p.fall;
  const t = f.ms <= 0 ? 1 : Math.min(1, (view.now - f.at) / f.ms);
  const row = f.fromRow + (f.toRow - f.fromRow) * cubicIn(t);
  if (f.toRow - f.fromRow > 0.5) {
    const cols = new Set(f.cells.map((c) => c.col));
    const top = Math.min(...f.cells.map((c) => c.row));
    ctx.save();
    for (const col of cols) {
      const y0 = cellY(f.fromRow + top);
      const y1 = cellY(row + top) + CELL * 0.5;
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(1, "rgba(255,255,255,0.7)");
      ctx.fillStyle = g;
      ctx.fill(roundRect(cellX(col) + 22, y0, CELL - 44, Math.max(0, y1 - y0), 24));
    }
    ctx.restore();
  }
  drawRods(ctx, f.cells, { x: GRID_X, y: cellY(row), size: CELL });
}

export function drawLandingFlash(ctx: Ctx, view: StackView): void {
  const l = view.landing;
  if (l === null) return;
  const t = (view.now - l.at) / LAND_FLASH_MS;
  if (t < 0 || t >= 1) return;
  ctx.save();
  ctx.globalAlpha = 0.6 * (1 - t) * (l.drop ? 1 : 0.5);
  fillRods(ctx, l.cells.filter((c) => c.row >= 0), { x: GRID_X, y: GRID_Y + boardBounce(view), size: CELL }, "#ffffff");
  ctx.restore();
}

function drawerFront(ctx: Ctx, y: number, x: number, alpha: number, count: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const front = roundRect(x + 4, y + 4, GRID_W - 8, CELL - 8, 14);
  shaded(ctx, front, tone(CABINET, 8), 8, 3);
  const mid = x + GRID_W / 2;
  inked(ctx, roundRect(mid - 120, y + 22, 240, CELL - 44, 8), GOLD.base, 5);
  inked(ctx, roundRect(mid - 108, y + 30, 216, CELL - 60, 5), FRAME.light, 0);
  label(ctx, count > 1 ? `FILED x${count}` : "FILED", mid, y + CELL / 2 + 11, { size: 30, color: PANEL.deep, tracking: 4 });
  for (const px of [x + 70, x + GRID_W - 70]) shaded(ctx, roundRect(px - 34, y + CELL / 2 - 9, 68, 18, 9), tone(STEEL, 4), 5, 2);
  ctx.restore();
}

/** The filed rows: they light up, a drawer front slams shut over them, then it slides away. */
export function drawFiling(ctx: Ctx, view: StackView): void {
  const clear = view.clear;
  if (clear === null) return;
  const t = view.now - clear.at;
  if (t < 0 || t >= CLEAR_MS) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(GRID_X - RAIL, GRID_Y, GRID_W + RAIL * 2, GRID_H);
  ctx.clip();
  if (t < FLASH_MS + DRAWER_IN_MS) drawRods(ctx, clear.rows, { x: GRID_X, y: GRID_Y, size: CELL, flash: Math.min(1, t / FLASH_MS) * 0.85 });
  const glow = t < FLASH_MS ? t / FLASH_MS : Math.max(0, 1 - (t - FLASH_MS) / 200);
  for (let r = 0; r < ROWS; r++) {
    if (((clear.mask >> r) & 1) === 0) continue;
    const y = cellY(r);
    if (glow > 0) {
      ctx.fillStyle = `rgba(255,236,170,${0.5 * glow})`;
      ctx.fillRect(GRID_X - RAIL, y, GRID_W + RAIL * 2, CELL);
    }
    if (t < FLASH_MS) continue;
    const slide = Math.min(1, (t - FLASH_MS) / DRAWER_IN_MS);
    const x = GRID_X - (GRID_W + 40) * (1 - cubicOut(slide));
    const fade = t < SLAM_MS ? 1 : 1 - (t - SLAM_MS) / (CLEAR_MS - SLAM_MS);
    drawerFront(ctx, y, x, Math.max(0, fade), clear.count);
  }
  ctx.restore();
}

/** Coral warning when the stack nears the crown: the well rim glows and the top rows redden. */
export function drawDanger(ctx: Ctx, height: number, now: number): void {
  if (height < ROWS - 4) return;
  const k = Math.min(1, (height - (ROWS - 4)) / 3);
  const pulse = 0.5 + 0.5 * Math.sin(now / 120);
  const g = ctx.createLinearGradient(0, GRID_Y, 0, GRID_Y + CELL * 3.5);
  g.addColorStop(0, `rgba(255,125,102,${(0.35 + 0.3 * pulse) * k})`);
  g.addColorStop(1, "rgba(255,125,102,0)");
  ctx.fillStyle = g;
  ctx.fillRect(GRID_X, GRID_Y, GRID_W, CELL * 3.5);
  ctx.save();
  ctx.strokeStyle = `rgba(255,125,102,${(0.45 + 0.55 * pulse) * k})`;
  ctx.lineWidth = 12;
  ctx.stroke(roundRect(GRID_X - 12, GRID_Y - 12, GRID_W + 24, GRID_H + 24, 16));
  ctx.strokeStyle = `rgba(255,180,163,${0.9 * k})`;
  ctx.lineWidth = 8;
  ctx.setLineDash([26, 18]);
  ctx.lineDashOffset = -now / 30;
  ctx.beginPath();
  ctx.moveTo(GRID_X + 6, GRID_Y + CELL * 2);
  ctx.lineTo(GRID_X + GRID_W - 6, GRID_Y + CELL * 2);
  ctx.stroke();
  ctx.restore();
}
