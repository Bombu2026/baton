import { alpha, blitCentered, createLayer, glowSprite, seeded, softShapes, type Ctx, type Layer, type Pt } from "./canvas";
import { buildCeoSprite, ceoHub, drawCeo, type CeoSprite, type PoseName } from "./ceo";
import { drawBackWallLight, drawCables, drawCeilingAndFloor, drawFan, drawPipes, drawStencil, drawLamp, drawWallDepth, drawWallFront, paintBackWallBase, wallGlowSprite } from "./duct";
import { drawHud, drawPopup, type HudState, type Popup } from "./hud";
import { compositeLight, createLightRig, drawMotes, isLit, makeMotes, renderLight, type LightRig, type Mote, type Occluder } from "./light";
import { BRAND, LIGHT, SHADE } from "./palette";
import { drawBill } from "./props";
import { DEPTH, PLAYER_X, VIEW, wallBlocks, type Fan, type Rect, type WallState } from "./world";

export interface Bill {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly fold: number;
}

export interface ForegroundBill {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly size: number;
}

export interface HeliFrame {
  readonly scroll: number;
  readonly time: number;
  readonly playerY: number;
  readonly pose: PoseName;
  readonly rotorAngle: number;
  readonly spin: number;
  readonly walls: readonly WallState[];
  readonly fan: Fan;
  readonly fanRotation: number;
  readonly bills: readonly Bill[];
  readonly foregroundBills: readonly ForegroundBill[];
  readonly stencil: { readonly text: string; readonly at: Pt } | null;
  readonly lamp: Pt | null;
  readonly hud: HudState;
  readonly popup: Popup | null;
}

export interface HeliArt {
  draw(ctx: Ctx, frame: HeliFrame): void;
}

interface Cache {
  readonly scale: number;
  readonly sprites: Readonly<Record<PoseName, CeoSprite>>;
  readonly light: LightRig;
  readonly batonGlow: Layer;
  readonly fanBloom: Layer;
  readonly dot: Layer;
  readonly bokeh: Layer;
  readonly overlay: Layer;
  readonly blurredBill: Layer;
  readonly backdrop: Layer;
  readonly wallGlow: Layer;
  readonly motes: readonly Mote[];
}

const CEO_SIZE = 1.2;

// Vignette and the cut-open slabs share one baked overlay: one full-screen blit per frame.
function bakeOverlay(scale: number): Layer {
  const layer = createLayer(VIEW.width, VIEW.height, scale);
  const { ctx } = layer;
  const g = ctx.createRadialGradient(VIEW.width * 0.5, VIEW.height * 0.48, 120, VIEW.width * 0.5, VIEW.height * 0.48, 420);
  g.addColorStop(0, "rgba(2, 8, 7, 0)");
  g.addColorStop(1, "rgba(2, 8, 7, 0.72)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawCutaway(ctx);
  return layer;
}

// A banknote right against the lens: blurred and pale, the nearest parallax plane. Baked once, blitted rotated.
const FG_BILL = 2.6;

function bakeBlurredBill(scale: number): Layer {
  const w = 46;
  const h = 34;
  const paper = softShapes(w, h, scale, 3.4, alpha("#d8ecc8", 0.42), (ctx) => ctx.fillRect(w / 2 - 5.5 * FG_BILL, h / 2 - 2.8 * FG_BILL, 11 * FG_BILL, 5.6 * FG_BILL));
  const mark = softShapes(w, h, scale, 2.6, alpha(BRAND.green, 0.5), (ctx) => {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 1.6 * FG_BILL, 0, Math.PI * 2);
    ctx.fill();
  });
  paper.ctx.save();
  paper.ctx.setTransform(1, 0, 0, 1, 0, 0);
  paper.ctx.drawImage(mark.canvas, 0, 0);
  paper.ctx.restore();
  return paper;
}

function drawForegroundBills(ctx: Ctx, sprite: Layer, bills: readonly ForegroundBill[]): void {
  for (const b of bills) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    const k = b.size;
    ctx.drawImage(sprite.canvas, (-sprite.width / 2) * k, (-sprite.height / 2) * k, sprite.width * k, sprite.height * k);
    ctx.restore();
  }
}

// Back wall base, grime and floor haze, baked as a 720-wide tile that scrolls at the back-wall rate.
const BACKDROP_TILE = 720;

function bakeBackdrop(scale: number): Layer {
  const layer = createLayer(BACKDROP_TILE, VIEW.height, scale);
  const { ctx } = layer;
  paintBackWallBase(ctx, BACKDROP_TILE);
  const rnd = seeded(23);
  for (let i = 0; i < 52; i += 1) {
    const x = rnd() * BACKDROP_TILE;
    const y = 110 + rnd() * 440;
    const r = 20 + rnd() * 70;
    const dark = rnd() < 0.6;
    for (const shift of [-BACKDROP_TILE, 0, BACKDROP_TILE]) {
      const g = ctx.createRadialGradient(x + shift, y, 0, x + shift, y, r);
      g.addColorStop(0, dark ? "rgba(0, 0, 0, 0.16)" : "rgba(120, 170, 150, 0.05)");
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(x + shift - r, y - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < 36; i += 1) {
    const x = rnd() * BACKDROP_TILE;
    const top = 110 + rnd() * 200;
    const g = ctx.createLinearGradient(0, top, 0, top + 120 + rnd() * 160);
    g.addColorStop(0, "rgba(0, 0, 0, 0.14)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, top, 0.8 + rnd() * 2.2, 300);
  }
  const haze = ctx.createLinearGradient(0, 380, 0, 552);
  haze.addColorStop(0, alpha(SHADE.tealLight, 0));
  haze.addColorStop(1, alpha(SHADE.tealLight, 0.22));
  ctx.fillStyle = haze;
  ctx.fillRect(0, 380, BACKDROP_TILE, 172);
  return layer;
}

function drawBackdrop(ctx: Ctx, tile: Layer, scroll: number): void {
  const offset = (((scroll * DEPTH) % BACKDROP_TILE) + BACKDROP_TILE) % BACKDROP_TILE;
  ctx.drawImage(tile.canvas, -offset, 0, tile.width, tile.height);
  if (BACKDROP_TILE - offset < VIEW.width) ctx.drawImage(tile.canvas, BACKDROP_TILE - offset, 0, tile.width, tile.height);
}

function bake(scale: number, fan: Fan): Cache {
  return {
    scale,
    sprites: { fly: buildCeoSprite("fly", scale), boost: buildCeoSprite("boost", scale), crash: buildCeoSprite("crash", scale) },
    light: createLightRig(fan.r),
    batonGlow: glowSprite(46, scale, [
      { at: 0, color: alpha(BRAND.white, 0.7) },
      { at: 0.22, color: alpha(BRAND.mint, 0.3) },
      { at: 1, color: alpha(BRAND.mint, 0) },
    ]),
    fanBloom: glowSprite(150, scale, [
      { at: 0, color: alpha(LIGHT.core, 0.22) },
      { at: 0.3, color: alpha(LIGHT.amber, 0.1) },
      { at: 1, color: alpha(LIGHT.ember, 0) },
    ]),
    dot: glowSprite(4, scale, [
      { at: 0, color: alpha(LIGHT.core, 1) },
      { at: 0.4, color: alpha(LIGHT.warm, 0.5) },
      { at: 1, color: alpha(LIGHT.warm, 0) },
    ]),
    bokeh: glowSprite(10, scale, [
      { at: 0, color: alpha(LIGHT.warm, 0.16) },
      { at: 0.75, color: alpha(LIGHT.warm, 0.13) },
      { at: 1, color: alpha(LIGHT.warm, 0) },
    ]),
    overlay: bakeOverlay(scale),
    blurredBill: bakeBlurredBill(scale),
    backdrop: bakeBackdrop(scale),
    wallGlow: wallGlowSprite(fan, scale),
    motes: makeMotes(110, 11),
  };
}

function occluders(frame: HeliFrame, rects: readonly Rect[]): readonly Occluder[] {
  const body: Occluder = { kind: "ellipse", center: { x: PLAYER_X + 2, y: frame.playerY - 8 }, rx: 14, ry: 26, opacity: 0.85 };
  return [...rects.map((rect): Occluder => ({ kind: "rect", rect, opacity: 1 })), body];
}

function drawBills(ctx: Ctx, frame: HeliFrame, rects: readonly Rect[]): void {
  for (const b of frame.bills) drawBill(ctx, b, b.angle, b.fold, isLit(frame.fan, b, rects) ? 1 : 0);
}

function drawPlayer(ctx: Ctx, cache: Cache, frame: HeliFrame): void {
  const sprite = cache.sprites[frame.pose];
  const hub = ceoHub(sprite, PLAYER_X, frame.playerY, CEO_SIZE);
  drawCeo(ctx, sprite, { x: PLAYER_X, y: frame.playerY, size: CEO_SIZE, rotorAngle: frame.rotorAngle, spin: frame.spin });
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  blitCentered(ctx, cache.batonGlow, hub.x + 6, hub.y);
  const g = cache.batonGlow;
  ctx.drawImage(g.canvas, hub.x - 34, hub.y - 9, 80, 18);
  ctx.restore();
}

function drawBokeh(ctx: Ctx, cache: Cache, time: number): void {
  const spots: readonly (readonly [number, number, number])[] = [
    [150, 452, 1.6],
    [312, 150, 1.2],
  ];
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const [x, y, s] of spots) blitCentered(ctx, cache.bokeh, x - time * 18 * s, y, s);
  ctx.restore();
}

// Top and bottom slabs are the duct cut open: dark, with the sheet-metal edge catching a little light.
function drawCutaway(ctx: Ctx): void {
  const top = ctx.createLinearGradient(0, 0, 0, VIEW.ceiling);
  top.addColorStop(0, "#010403");
  top.addColorStop(1, "#05100e");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, VIEW.width, VIEW.ceiling);
  const bottom = ctx.createLinearGradient(0, VIEW.floor, 0, VIEW.height);
  bottom.addColorStop(0, "#05100e");
  bottom.addColorStop(1, "#010403");
  ctx.fillStyle = bottom;
  ctx.fillRect(0, VIEW.floor, VIEW.width, VIEW.height - VIEW.floor);
  ctx.fillStyle = "#0d1c1a";
  ctx.fillRect(0, VIEW.ceiling - 3, VIEW.width, 3);
  ctx.fillRect(0, VIEW.floor, VIEW.width, 3);
  ctx.fillStyle = alpha("#9fc7b6", 0.16);
  ctx.fillRect(0, VIEW.ceiling - 3, VIEW.width, 0.6);
  ctx.fillRect(0, VIEW.floor + 2.4, VIEW.width, 0.6);
}

export function createHeliArt(scale: number, fan: Fan): HeliArt {
  const cache = bake(scale, fan);
  return {
    draw(ctx, frame) {
      ctx.save();
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const rects = frame.walls.flatMap(wallBlocks);
      drawBackdrop(ctx, cache.backdrop, frame.scroll);
      drawBackWallLight(ctx, frame.scroll, frame.fan, cache.wallGlow);
      if (frame.lamp) drawLamp(ctx, frame.lamp);
      if (frame.stencil) drawStencil(ctx, frame.stencil.text, frame.stencil.at);
      drawFan(ctx, frame.fan, frame.fanRotation);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      blitCentered(ctx, cache.fanBloom, frame.fan.x, frame.fan.y);
      ctx.restore();
      drawCeilingAndFloor(ctx, frame.scroll, frame.fan);
      for (const w of frame.walls) drawWallDepth(ctx, w, frame.fan);
      drawPipes(ctx, frame.walls, frame.scroll, frame.fan);
      drawCables(ctx, frame.walls, frame.fan);
      renderLight(cache.light, frame.fan, frame.fanRotation, occluders(frame, rects));
      compositeLight(ctx, cache.light, 0.74);
      for (const w of frame.walls) drawWallFront(ctx, w, frame.fan, frame.time);
      drawBills(ctx, frame, rects);
      drawPlayer(ctx, cache, frame);
      drawMotes(ctx, cache.motes, cache.dot, frame.time, frame.fan, rects);
      drawBokeh(ctx, cache, frame.time);
      ctx.drawImage(cache.overlay.canvas, 0, 0, VIEW.width, VIEW.height);
      drawForegroundBills(ctx, cache.blurredBill, frame.foregroundBills);
      if (frame.popup) drawPopup(ctx, frame.popup);
      drawHud(ctx, frame.hud);
      ctx.restore();
    },
  };
}
