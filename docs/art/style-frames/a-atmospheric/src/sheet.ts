import { alpha, glowSprite, blitCentered, type Ctx, type Pt } from "./canvas";
import { buildCeoSprite, ceoHub, drawCeo, type PoseName } from "./ceo";
import { BRAND, LIGHT, SHADE } from "./palette";
import { drawTonfaStatic } from "./tonfa";
import { drawSpark, drawBill } from "./props";

const WIDTH = 1920;
const HEIGHT = 1080;
const SCALE = 6;
const LW = WIDTH / SCALE;
const LH = HEIGHT / SCALE;

interface Column {
  readonly pose: PoseName;
  readonly title: string;
  readonly caption: string;
  readonly x: number;
}

const COLUMNS: readonly Column[] = [
  { pose: "fly", title: "FLIGHT", caption: "Cruising. Paw in pocket.", x: LW * 0.18 },
  { pose: "boost", title: "BOOST", caption: "Tap. The rotor spins up.", x: LW * 0.5 },
  { pose: "crash", title: "CRASH", caption: "Partition. Rotor lost.", x: LW * 0.82 },
];

const FIGURE_Y = 100;
const SIZE = 1.25;

function backdrop(ctx: Ctx): void {
  const g = ctx.createLinearGradient(0, 0, 0, LH);
  g.addColorStop(0, SHADE.deep);
  g.addColorStop(1, SHADE.ink);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, LW, LH);
  for (const col of COLUMNS) {
    const spot = ctx.createRadialGradient(col.x + 26, FIGURE_Y - 16, 0, col.x + 26, FIGURE_Y - 16, 74);
    spot.addColorStop(0, alpha(LIGHT.amber, 0.24));
    spot.addColorStop(0.5, alpha(SHADE.tealLight, 0.12));
    spot.addColorStop(1, alpha(SHADE.teal, 0));
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, LW, LH);
  }
}

function labels(ctx: Ctx): void {
  ctx.textAlign = "center";
  for (const col of COLUMNS) {
    ctx.font = "800 7px Manrope";
    ctx.fillStyle = BRAND.mint;
    ctx.fillText(col.title, col.x, LH - 26);
    ctx.font = "400 4.4px 'DM Sans'";
    ctx.fillStyle = alpha(BRAND.cream, 0.7);
    ctx.fillText(col.caption, col.x, LH - 18);
  }
  ctx.textAlign = "left";
  ctx.font = "800 4.6px Manrope";
  ctx.fillStyle = alpha(BRAND.cream, 0.55);
  ctx.fillText("BATON CORPORATION  /  CEO  /  DIRECTION A, ATMOSPHERIC", 8, 11);
}

function crashExtras(ctx: Ctx, at: Pt): void {
  drawTonfaStatic(ctx, { x: at.x + 8, y: at.y - 66 }, 0.55, SIZE);
  drawSpark(ctx, { x: at.x + 30, y: at.y - 24 }, 4.2, BRAND.gold);
  drawSpark(ctx, { x: at.x + 26, y: at.y - 40 }, 2.6, BRAND.mint);
  drawSpark(ctx, { x: at.x + 34, y: at.y - 8 }, 2.2, BRAND.cream);
  drawBill(ctx, { x: at.x - 22, y: at.y - 6 }, -0.6, 1);
  drawBill(ctx, { x: at.x + 18, y: at.y + 18 }, 0.9, 0.9);
}

export function renderSheet(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable");
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  backdrop(ctx);
  const glow = glowSprite(40, SCALE, [
    { at: 0, color: alpha(BRAND.white, 0.5) },
    { at: 0.35, color: alpha(BRAND.mint, 0.18) },
    { at: 1, color: alpha(BRAND.mint, 0) },
  ]);
  for (const col of COLUMNS) {
    const sprite = buildCeoSprite(col.pose, SCALE * SIZE);
    const spin = col.pose === "boost" ? 1.8 : 1;
    if (sprite.pose.holdsRotor) {
      const hub = ceoHub(sprite, col.x, FIGURE_Y, SIZE);
      ctx.globalCompositeOperation = "lighter";
      blitCentered(ctx, glow, hub.x + 6, hub.y);
      ctx.globalCompositeOperation = "source-over";
    }
    drawCeo(ctx, sprite, { x: col.x, y: FIGURE_Y, size: SIZE, rotorAngle: 0.35, spin });
    if (col.pose === "crash") crashExtras(ctx, { x: col.x, y: FIGURE_Y });
  }
  labels(ctx);
}
