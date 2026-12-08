// The open space in layers. The back wall and the cubicle fronts are painted once into
// off-screen layers; the colleagues live between them. Art units: the 1080 x 1920 frame.

import {
  BRAND,
  CORAL,
  FRAME,
  GOLD,
  INK,
  PANEL,
  PAPER,
  ROOM,
  WOOD,
  blitStatic,
  drawBaton,
  drawClock,
  drawFilingCabinet,
  drawMonitor,
  drawMug,
  drawPaperBall,
  drawPlant,
  drawStickyNote,
  ellipse,
  hash01,
  inked,
  label,
  paintStatic,
  roundRect,
  shaded,
  tone,
  type CanvasFactory,
  type Ctx,
  type StaticLayer,
} from "@baton/art";

const W = 1080;
const H = 1920;
export const CEILING_Y = 180;
export const WALL_Y = 300;
/** Top of the cubicle partitions and the line where the floor starts. */
export const PARTITION_Y = 975;
export const HORIZON_Y = 1200;
export const CUBICLES: readonly (readonly [number, number])[] = [
  [18, 246],
  [282, 246],
  [552, 246],
  [816, 246],
];

function windowView(ctx: Ctx, x: number, y: number, w: number, h: number, seed: number): void {
  shaded(ctx, roundRect(x, y, w, h, 10), tone(FRAME, 8), 8, 0);
  const glass = roundRect(x + 16, y + 16, w - 32, h - 32, 4);
  ctx.save();
  ctx.clip(glass);
  const sky = ctx.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, "#8fd2ee");
  sky.addColorStop(0.7, "#d9f1f4");
  sky.addColorStop(1, "#fff0d0");
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (const [cx, cy, r] of [[x + w * 0.3, y + 70, 26], [x + w * 0.42, y + 62, 34], [x + w * 0.55, y + 72, 24]] as const) ctx.fill(ellipse(cx + seed * 30, cy, r * 1.4, r * 0.8));
  for (let k = 0; k < 7; k++) {
    const bw = 46 + hash01(seed * 17 + k) * 36;
    const bh = 110 + hash01(seed * 5 + k * 3) * 190;
    const bx = x + 6 + k * (w / 6.2);
    ctx.fillStyle = k % 2 ? "#bfe2d2" : "#d3ecdf";
    ctx.fillRect(bx, y + h - bh, bw, bh);
    ctx.fillStyle = "#a6d3bf";
    for (let wy = y + h - bh + 14; wy < y + h - 12; wy += 24) for (let wx = bx + 7; wx < bx + bw - 9; wx += 16) ctx.fillRect(wx, wy, 7, 11);
  }
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  ctx.beginPath();
  ctx.moveTo(x + w * 0.22, y);
  ctx.lineTo(x + w * 0.36, y);
  ctx.lineTo(x + w * 0.12, y + h);
  ctx.lineTo(x - w * 0.02, y + h);
  ctx.closePath();
  ctx.fill();
  const blind = h * (0.2 + hash01(seed * 9) * 0.18);
  for (let by = y + 16; by < y + 16 + blind; by += 15) {
    ctx.fillStyle = "#f6f0e1";
    ctx.fillRect(x, by, w, 11);
    ctx.fillStyle = "#dcd1b8";
    ctx.fillRect(x, by + 9, w, 3);
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.stroke(glass);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 16);
  ctx.lineTo(x + w / 2, y + h - 16);
  ctx.stroke();
  inked(ctx, roundRect(x - 14, y + h - 10, w + 28, 22, 6), FRAME.light, 6);
}

/** "Think inside the box": the motivational poster of Baton Corp. */
function poster(ctx: Ctx, cx: number, cy: number): void {
  const w = 230;
  const h = 176;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.025);
  inked(ctx, roundRect(-w / 2 + 8, -h / 2 + 10, w, h, 8), "rgba(90,62,28,0.18)", 0);
  shaded(ctx, roundRect(-w / 2, -h / 2, w, h, 8), tone(FRAME, 5), 7, 0);
  inked(ctx, roundRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 64, 4), BRAND.forestRaised, 4);
  inked(ctx, roundRect(-30, -40, 60, 40, 5), PANEL.base, 4);
  inked(ctx, roundRect(-16, -44, 32, 6, 3), "#06150f", 2);
  drawBaton(ctx, { x: 0, y: -66, angle: Math.PI / 2 + 0.25, length: 62, line: 3.4, detail: "simple" });
  ctx.fillStyle = GOLD.light;
  for (const [sx, sy] of [[-70, -56], [64, -30], [-58, -10]] as const) ctx.fill(ellipse(sx, sy, 3, 3));
  label(ctx, "THINK INSIDE", 0, h / 2 - 30, { size: 19, color: INK, tracking: 2 });
  label(ctx, "THE BOX", 0, h / 2 - 10, { size: 19, color: PANEL.deep, tracking: 3 });
  ctx.restore();
}

function ceiling(ctx: Ctx): void {
  ctx.fillStyle = ROOM.ceiling;
  ctx.fillRect(0, CEILING_Y, W, WALL_Y - CEILING_Y);
  ctx.strokeStyle = "rgba(10,28,21,0.12)";
  ctx.lineWidth = 3;
  for (let x = -40; x < W; x += 120) {
    ctx.beginPath();
    ctx.moveTo(x, CEILING_Y);
    ctx.lineTo(x + (x - W / 2) * 0.18, WALL_Y);
    ctx.stroke();
  }
  ctx.fillStyle = ROOM.ceilingDeep;
  ctx.fillRect(0, WALL_Y - 14, W, 14);
  for (const x of [150, 930]) {
    inked(ctx, roundRect(x - 100, WALL_Y - 54, 200, 30, 10), "#fffbe8", 6);
    const glow = ctx.createLinearGradient(0, WALL_Y - 30, 0, 820);
    glow.addColorStop(0, "rgba(255,246,206,0.55)");
    glow.addColorStop(1, "rgba(255,246,206,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.moveTo(x - 100, WALL_Y - 24);
    ctx.lineTo(x + 100, WALL_Y - 24);
    ctx.lineTo(x + 230, 820);
    ctx.lineTo(x - 230, 820);
    ctx.closePath();
    ctx.fill();
  }
}

function carpet(ctx: Ctx): void {
  const g = ctx.createLinearGradient(0, HORIZON_Y, 0, H);
  g.addColorStop(0, ROOM.carpetDeep);
  g.addColorStop(1, ROOM.carpet);
  ctx.fillStyle = g;
  ctx.fillRect(0, HORIZON_Y, W, H - HORIZON_Y);
  const vy = HORIZON_Y - 640;
  ctx.strokeStyle = "rgba(10,28,21,0.1)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = -1800; x <= W + 1800; x += 170) {
    const k = (HORIZON_Y - vy) / (H - vy);
    ctx.moveTo(W / 2 + (x - W / 2) * k, HORIZON_Y);
    ctx.lineTo(x, H);
  }
  for (let r = 1; r < 9; r++) {
    const y = HORIZON_Y + (H - HORIZON_Y) * (r / 8) ** 1.7;
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
  for (const [x, y, r] of [[200, HORIZON_Y + 200, 250], [870, HORIZON_Y + 330, 280], [540, H - 160, 320]] as const) {
    const pool = ctx.createRadialGradient(x, y, 10, x, y, r);
    pool.addColorStop(0, "rgba(255,246,206,0.32)");
    pool.addColorStop(1, "rgba(255,246,206,0)");
    ctx.fillStyle = pool;
    ctx.fill(ellipse(x, y, r * 1.4, r * 0.5));
  }
}

function paintBack(ctx: Ctx): void {
  const wall = ctx.createLinearGradient(0, WALL_Y, 0, PARTITION_Y);
  wall.addColorStop(0, ROOM.wallTop);
  wall.addColorStop(0.25, ROOM.wall);
  wall.addColorStop(1, ROOM.wallWarm);
  ctx.fillStyle = wall;
  ctx.fillRect(0, WALL_Y, W, PARTITION_Y - WALL_Y);
  ceiling(ctx);
  windowView(ctx, 34, 420, 300, 380, 1);
  windowView(ctx, 746, 420, 300, 380, 2);
  drawClock(ctx, { x: 540, y: 470, hours: 4.85, scale: 0.85 });
  poster(ctx, 540, 690);
  ctx.fillStyle = PANEL.shade;
  ctx.fillRect(0, PARTITION_Y - 40, W, HORIZON_Y - PARTITION_Y + 40);
  ctx.fillStyle = "rgba(10,28,21,0.18)";
  ctx.fillRect(0, PARTITION_Y - 40, W, 10);
  carpet(ctx);
}

function cubicleFront(ctx: Ctx, x: number, w: number, i: number): void {
  const top = PARTITION_Y;
  drawMonitor(ctx, { x: x + (i % 2 ? w * 0.78 : w * 0.24), y: top + 6, scale: 0.42, content: i % 2 ? "code" : "chart" });
  const face = roundRect(x, top, w, HORIZON_Y - top + 4, 6);
  shaded(ctx, face, { ramp: PANEL, shade: [10, 0], deep: [4, 0], light: [-5, 0] }, 7, 0);
  ctx.strokeStyle = PANEL.shade;
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 16, top + 26, w - 32, HORIZON_Y - top - 44);
  inked(ctx, roundRect(x - 6, top - 10, w + 12, 18, 6), FRAME.base, 5);
  inked(ctx, roundRect(x + w / 2 - 52, top + 44, 104, 30, 5), FRAME.base, 4);
  label(ctx, `DEPT ${String(i + 3).padStart(2, "0")}`, x + w / 2, top + 66, { size: 15, color: PANEL.deep, tracking: 1 });
  const colors = ["gold", "mint", "coral", "gold"] as const;
  drawStickyNote(ctx, { x: x + w * (i % 2 ? 0.2 : 0.82), y: top + 110, scale: 0.55, angle: (hash01(i * 7) - 0.5) * 0.5, color: colors[i] ?? "gold", mark: i === 2 ? "heart" : i === 1 ? "gm" : "lines" });
}

/** Office water cooler: a translucent bottle on a cream stand. Origin: floor. */
function waterCooler(ctx: Ctx, x: number, y: number, s: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = "rgba(90,62,28,0.2)";
  ctx.fill(ellipse(6, 4, 70, 14));
  shaded(ctx, roundRect(-52, -190, 104, 190, 12), tone(FRAME, 8), 8, 0);
  inked(ctx, roundRect(-40, -150, 80, 56, 8), "#d9eef0", 5);
  inked(ctx, roundRect(-30, -122, 18, 12, 3), CORAL.base, 3);
  inked(ctx, roundRect(12, -122, 18, 12, 3), "#6fb8e0", 3);
  const bottle = new Path2D();
  bottle.moveTo(-16, -190);
  bottle.lineTo(-16, -204);
  bottle.quadraticCurveTo(-50, -212, -50, -250);
  bottle.lineTo(-50, -320);
  bottle.quadraticCurveTo(-50, -342, -28, -342);
  bottle.lineTo(28, -342);
  bottle.quadraticCurveTo(50, -342, 50, -320);
  bottle.lineTo(50, -250);
  bottle.quadraticCurveTo(50, -212, 16, -204);
  bottle.lineTo(16, -190);
  bottle.closePath();
  inked(ctx, bottle, "rgba(150,212,235,0.85)", 7);
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.fillRect(-36, -326, 10, 80);
  ctx.strokeStyle = "rgba(10,28,21,0.25)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-50, -282);
  ctx.lineTo(50, -282);
  ctx.stroke();
  ctx.restore();
}

function paintFront(ctx: Ctx): void {
  CUBICLES.forEach(([x, w], i) => cubicleFront(ctx, x, w, i));
  inked(ctx, roundRect(-10, HORIZON_Y - 6, W + 20, 16, 4), FRAME.shade, 6);
  drawFilingCabinet(ctx, { x: 46, y: HORIZON_Y + 118, scale: 0.62, open: 0.6, labels: ["IDEAS", "OLD", "MEH", "NOPE"] });
  waterCooler(ctx, 1028, HORIZON_Y + 122, 0.62);
  for (const [x, y, a] of [[188, HORIZON_Y + 86, 0.4], [880, HORIZON_Y + 104, -0.6], [250, HORIZON_Y + 128, 1.3]] as const) drawPaperBall(ctx, { x, y, scale: 0.55, angle: a });
}

export interface Room {
  /** Wall, windows, ceiling, floor. */
  back(ctx: Ctx, pixelRatio: number): void;
  /** Cubicle fronts, drawn over the colleagues. */
  front(ctx: Ctx, pixelRatio: number): void;
}

/** Paints each layer once per pixel ratio, then blits it. */
// With the default canvases the room is painted once per pixel ratio for the page: the site's
// preview paints it, and the run that follows finds it ready.
const SHARED_ROOMS = new Map<number, { readonly back: StaticLayer; readonly front: StaticLayer }>();
const MAX_SHARED_ROOMS = 2;

function paintRoomLayers(r: number, factory: CanvasFactory | undefined): { readonly back: StaticLayer; readonly front: StaticLayer } {
  const o = factory === undefined ? { pixelRatio: r } : { pixelRatio: r, factory };
  return { back: paintStatic(o, 0, 0, W, H, paintBack), front: paintStatic(o, 0, PARTITION_Y - 200, W, HORIZON_Y - PARTITION_Y + 360, paintFront) };
}

function roomLayers(r: number, factory: CanvasFactory | undefined): { readonly back: StaticLayer; readonly front: StaticLayer } {
  if (factory !== undefined) return paintRoomLayers(r, factory);
  const known = SHARED_ROOMS.get(r);
  if (known !== undefined) return known;
  const made = paintRoomLayers(r, undefined);
  SHARED_ROOMS.set(r, made);
  const oldest = SHARED_ROOMS.keys().next().value;
  if (SHARED_ROOMS.size > MAX_SHARED_ROOMS && oldest !== undefined) SHARED_ROOMS.delete(oldest);
  return made;
}

export function createRoom(factory?: CanvasFactory): Room {
  let ratio = 0;
  let back: StaticLayer | null = null;
  let front: StaticLayer | null = null;
  const refresh = (r: number): void => {
    if (Math.abs(r - ratio) < 1e-3 && back !== null && front !== null) return;
    ratio = r;
    const layers = roomLayers(r, factory);
    back = layers.back;
    front = layers.front;
  };
  return {
    back(ctx, r) {
      refresh(r);
      if (back !== null) blitStatic(ctx, back);
    },
    front(ctx, r) {
      refresh(r);
      if (front !== null) blitStatic(ctx, front);
    },
  };
}

/** Desk corner, mug and plant in the foreground: they feel the air conditioning too. */
export function drawForeground(ctx: Ctx, t: number, wind: number): void {
  const desk = roundRect(-40, H - 190, 300, 56, 12);
  shaded(ctx, desk, tone(WOOD, 8), 8, 0);
  shaded(ctx, roundRect(-40, H - 140, 270, 200, 8), tone({ base: "#c4884d", shade: "#a86f39", deep: "#865527", light: "#dfa970" }, 8), 8, 0);
  inked(ctx, roundRect(18, H - 222, 112, 32, 4), PAPER.base, 5);
  const flap = Math.sin(t * 9) * 0.04 * Math.abs(wind) + wind * 0.03;
  ctx.save();
  ctx.translate(32, H - 228);
  ctx.rotate(flap);
  inked(ctx, roundRect(0, -32, 112, 32, 4), PAPER.light, 5);
  ctx.restore();
  drawMug(ctx, { x: 196, y: H - 230, scale: 0.85, steam: 0.6 + 0.4 * Math.sin(t * 2) });
  drawPlant(ctx, { x: 1000, y: H - 20, scale: 1.45, sway: wind * 1.6 + Math.sin(t * (1.5 + Math.abs(wind))) * (0.6 + Math.abs(wind) * 0.5) });
}
