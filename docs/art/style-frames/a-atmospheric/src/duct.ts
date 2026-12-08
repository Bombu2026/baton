import { alpha, ellipsePath, glowSprite, mix, polygon, type Ctx, type Layer, type Pt } from "./canvas";
import { BRAND, LIGHT, SHADE } from "./palette";
import { BACK_BOTTOM, BACK_TOP, DEPTH, VIEW, VP, WALL_WIDTH, backWallX, depthScale, project, wallBlocks, type Fan, type WallState } from "./world";

const RING_SPACING = 132;
const RING_WIDTH = 4.6;

const proximity = (x: number, y: number, fan: Fan, reach: number): number => Math.max(0, 1 - Math.hypot(x - fan.x, y - fan.y) / reach);

// Static part of the back wall, baked once into a horizontally tiling layer.
export function paintBackWallBase(ctx: Ctx, width: number): void {
  const base = ctx.createLinearGradient(0, BACK_TOP, 0, BACK_BOTTOM);
  base.addColorStop(0, "#0c2427");
  base.addColorStop(0.5, "#123334");
  base.addColorStop(1, "#0c2221");
  ctx.fillStyle = base;
  ctx.fillRect(0, BACK_TOP, width, BACK_BOTTOM - BACK_TOP);
  for (const y of [236, 424]) {
    ctx.fillStyle = alpha("#000000", 0.42);
    ctx.fillRect(0, y, width, 0.8);
    ctx.fillStyle = alpha(LIGHT.warm, 0.05);
    ctx.fillRect(0, y + 0.8, width, 0.6);
  }
}

export function wallGlowSprite(fan: Fan, scale: number): Layer {
  const inner = 0.8 / 3.6;
  return glowSprite(fan.r * 3.6, scale, [
    { at: 0, color: alpha(LIGHT.amber, 0.38) },
    { at: inner, color: alpha(LIGHT.amber, 0.38) },
    { at: inner + (1 - inner) * 0.35, color: alpha(LIGHT.ember, 0.16) },
    { at: 1, color: alpha(LIGHT.ember, 0) },
  ]);
}

export function drawBackWallLight(ctx: Ctx, scroll: number, fan: Fan, glow: Layer): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, BACK_TOP, VIEW.width, BACK_BOTTOM - BACK_TOP);
  ctx.clip();
  ctx.drawImage(glow.canvas, fan.x - glow.width / 2, fan.y - glow.height / 2, glow.width, glow.height);
  ctx.restore();
  drawRings(ctx, scroll, fan);
}

function ringXs(scroll: number): readonly number[] {
  const first = Math.floor((scroll - VIEW.width) / RING_SPACING) * RING_SPACING;
  const xs: number[] = [];
  for (let wx = first; wx < scroll + VIEW.width * 2; wx += RING_SPACING) xs.push(wx - scroll);
  return xs;
}

function drawRings(ctx: Ctx, scroll: number, fan: Fan): void {
  for (const x of ringXs(scroll)) {
    const far = VP.x + (x - VP.x) * DEPTH;
    if (far < -10 || far > VIEW.width + 10) continue;
    const w = RING_WIDTH * DEPTH;
    const glow = proximity(far, fan.y, fan, 190);
    ctx.fillStyle = mix("#173a3b", "#6a5a3c", glow * 0.8);
    ctx.fillRect(far, BACK_TOP, w, BACK_BOTTOM - BACK_TOP);
    ctx.fillStyle = alpha("#000000", 0.45);
    ctx.fillRect(far - 1.2, BACK_TOP, 1.2, BACK_BOTTOM - BACK_TOP);
    ctx.fillStyle = alpha(LIGHT.warm, 0.1 + glow * 0.45);
    ctx.fillRect(far + (far < fan.x ? w - 0.6 : 0), BACK_TOP, 0.6, BACK_BOTTOM - BACK_TOP);
    for (let y = BACK_TOP + 10; y < BACK_BOTTOM - 6; y += 22) {
      ctx.fillStyle = alpha("#000000", 0.4);
      ctx.fillRect(far + w * 0.5 - 0.5, y, 1, 1);
    }
  }
}

export function drawCeilingAndFloor(ctx: Ctx, scroll: number, fan: Fan): void {
  const ceil = ctx.createLinearGradient(0, VIEW.ceiling, 0, BACK_TOP);
  ceil.addColorStop(0, "#030908");
  ceil.addColorStop(1, "#11292a");
  ctx.fillStyle = ceil;
  ctx.fillRect(0, VIEW.ceiling, VIEW.width, BACK_TOP - VIEW.ceiling);
  const floor = ctx.createLinearGradient(0, BACK_BOTTOM, 0, VIEW.floor);
  floor.addColorStop(0, "#183634");
  floor.addColorStop(1, "#040b0a");
  ctx.fillStyle = floor;
  ctx.fillRect(0, BACK_BOTTOM, VIEW.width, VIEW.floor - BACK_BOTTOM);
  const sheen = ctx.createRadialGradient(fan.x - 30, BACK_BOTTOM + 8, 0, fan.x - 30, BACK_BOTTOM + 8, 150);
  sheen.addColorStop(0, alpha(LIGHT.amber, 0.38));
  sheen.addColorStop(1, alpha(LIGHT.amber, 0));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, BACK_BOTTOM, VIEW.width, VIEW.floor - BACK_BOTTOM);
  ctx.clip();
  ctx.translate(0, BACK_BOTTOM);
  ctx.scale(1, 0.22);
  ctx.translate(0, -BACK_BOTTOM);
  ctx.fillStyle = sheen;
  ctx.fillRect(0, BACK_BOTTOM - 200, VIEW.width, 400);
  ctx.restore();
  for (const z of [0.36, 0.7]) {
    const yc = project(0, VIEW.ceiling, z).y;
    const yf = project(0, VIEW.floor, z).y;
    ctx.fillStyle = alpha("#000000", 0.35);
    ctx.fillRect(0, yc, VIEW.width, 0.7);
    ctx.fillRect(0, yf, VIEW.width, 0.7);
  }
  for (const x of ringXs(scroll)) {
    const far = VP.x + (x - VP.x) * DEPTH;
    const glow = proximity(far, fan.y, fan, 220);
    const color = mix("#10292a", "#5e4c31", glow * 0.7);
    polygon(ctx, [
      { x, y: VIEW.ceiling },
      { x: x + RING_WIDTH, y: VIEW.ceiling },
      { x: far + RING_WIDTH * DEPTH, y: BACK_TOP },
      { x: far, y: BACK_TOP },
    ]);
    ctx.fillStyle = color;
    ctx.fill();
    polygon(ctx, [
      { x, y: VIEW.floor },
      { x: x + RING_WIDTH, y: VIEW.floor },
      { x: far + RING_WIDTH * DEPTH, y: BACK_BOTTOM },
      { x: far, y: BACK_BOTTOM },
    ]);
    ctx.fillStyle = mix("#163634", "#7a6040", glow * 0.8);
    ctx.fill();
  }
}

export function drawFan(ctx: Ctx, fan: Fan, rotation: number): void {
  const { x, y, r } = fan;
  ellipsePath(ctx, x, y, r * 1.16, r * 1.16);
  ctx.fillStyle = "#050d0c";
  ctx.fill();
  const light = ctx.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, "#ffe6b8");
  light.addColorStop(0.45, "#f2c27a");
  light.addColorStop(0.8, "#cf8644");
  light.addColorStop(1, "#5e301a");
  ellipsePath(ctx, x, y, r, r);
  ctx.fillStyle = light;
  ctx.fill();
  ctx.save();
  ctx.translate(x, y);
  for (const [offset, shade] of [[-0.09, 0.45], [0, 1]] as const) {
    ctx.globalAlpha = shade;
    for (let i = 0; i < 5; i += 1) {
      ctx.save();
      ctx.rotate(rotation + offset + (i * Math.PI * 2) / 5);
      const pol = (k: number, a: number): readonly [number, number] => [Math.cos(a) * r * k, Math.sin(a) * r * k];
      ctx.beginPath();
      ctx.moveTo(...pol(0.2, -0.42));
      ctx.bezierCurveTo(...pol(0.5, -0.62), ...pol(0.8, -0.72), ...pol(0.97, -0.66));
      ctx.quadraticCurveTo(...pol(1.02, -0.2), ...pol(0.96, 0.2));
      ctx.bezierCurveTo(...pol(0.7, 0.24), ...pol(0.42, 0.34), ...pol(0.2, 0.36));
      ctx.closePath();
      ctx.fillStyle = "#081311";
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
  ellipsePath(ctx, 0, 0, r * 0.22, r * 0.22);
  ctx.fillStyle = "#0a1513";
  ctx.fill();
  ellipsePath(ctx, 0, 0, r * 0.22, r * 0.22);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = alpha(LIGHT.warm, 0.35);
  ctx.stroke();
  ctx.lineWidth = 0.55;
  ctx.strokeStyle = alpha("#040a09", 0.75);
  for (const k of [0.45, 0.72]) {
    ellipsePath(ctx, 0, 0, r * k, r * k);
    ctx.stroke();
  }
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4 + 0.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.stroke();
  }
  ellipsePath(ctx, 0, 0, r * 1.04, r * 1.04);
  ctx.lineWidth = r * 0.12;
  ctx.strokeStyle = "#0b1715";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.98, Math.PI * 0.6, Math.PI * 1.45);
  ctx.lineWidth = 1;
  ctx.strokeStyle = alpha(LIGHT.warm, 0.5);
  ctx.stroke();
  // Atmospheric perspective: the fan is the farthest object, so haze lifts its blacks and dims its whites.
  ellipsePath(ctx, 0, 0, r * 1.2, r * 1.2);
  ctx.fillStyle = alpha("#6b5a40", 0.3);
  ctx.fill();
  ctx.restore();
}

function quad(ctx: Ctx, pts: readonly Pt[], fill: string | CanvasGradient): void {
  polygon(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
}

function far(x: number, y: number): Pt {
  return project(x, y, 1);
}

// Faces seen in perspective: side faces turned to the vanishing point, and the slot through the gap.
export function drawWallDepth(ctx: Ctx, wall: WallState, fan: Fan): void {
  const x0 = wall.x;
  const x1 = wall.x + WALL_WIDTH;
  const glow = proximity(x1, (wall.gapTop + wall.gapBottom) / 2, fan, 260);
  for (const b of wallBlocks(wall)) {
    const y0 = b.y;
    const y1 = b.y + b.h;
    if (x1 < VP.x) {
      const g = ctx.createLinearGradient(x1, 0, far(x1, 0).x, 0);
      g.addColorStop(0, "#0a1a18");
      g.addColorStop(1, mix("#16302d", "#6b5034", glow));
      quad(ctx, [{ x: x1, y: y0 }, far(x1, y0), far(x1, y1), { x: x1, y: y1 }], g);
    }
    if (x0 > VP.x) {
      const g = ctx.createLinearGradient(x0, 0, far(x0, 0).x, 0);
      g.addColorStop(0, "#050e0d");
      g.addColorStop(1, "#0b1b1a");
      quad(ctx, [{ x: x0, y: y0 }, far(x0, y0), far(x0, y1), { x: x0, y: y1 }], g);
    }
  }
  const tint = wall.passed ? LIGHT.coolRim : LIGHT.amber;
  if (wall.gapTop < VP.y) {
    const g = ctx.createLinearGradient(0, wall.gapTop, 0, far(0, wall.gapTop).y);
    g.addColorStop(0, "#0b1917");
    g.addColorStop(1, mix("#183230", tint, 0.25 + glow * 0.45));
    quad(ctx, [{ x: x0, y: wall.gapTop }, { x: x1, y: wall.gapTop }, far(x1, wall.gapTop), far(x0, wall.gapTop)], g);
  }
  if (wall.gapBottom > VP.y) {
    const g = ctx.createLinearGradient(0, wall.gapBottom, 0, far(0, wall.gapBottom).y);
    g.addColorStop(0, "#0b1917");
    g.addColorStop(1, mix("#183230", tint, 0.3 + glow * 0.5));
    quad(ctx, [{ x: x0, y: wall.gapBottom }, { x: x1, y: wall.gapBottom }, far(x1, wall.gapBottom), far(x0, wall.gapBottom)], g);
  }
}

interface Pipe {
  readonly z: number;
  readonly r: number;
  readonly onCeiling: boolean;
}

const PIPES: readonly Pipe[] = [
  { z: 0.5, r: 7.5, onCeiling: true },
  { z: 0.55, r: 5.5, onCeiling: false },
];

function segments(walls: readonly WallState[], z: number): readonly (readonly [number, number])[] {
  const s = depthScale(z);
  const px = (x: number): number => VP.x + (x - VP.x) * s;
  const sorted = [...walls].sort((a, b) => a.x - b.x);
  const out: (readonly [number, number])[] = [];
  let start = -40;
  for (const w of sorted) {
    out.push([px(start), px(w.x)]);
    start = w.x + WALL_WIDTH;
  }
  out.push([px(start), px(VIEW.width + 80)]);
  return out;
}

export function drawPipes(ctx: Ctx, walls: readonly WallState[], scroll: number, fan: Fan): void {
  for (const pipe of PIPES) {
    const s = depthScale(pipe.z);
    const r = pipe.r * s;
    const surface = project(0, pipe.onCeiling ? VIEW.ceiling : VIEW.floor, pipe.z).y;
    const yc = pipe.onCeiling ? surface + r + 1 : surface - r - 1;
    const g = ctx.createLinearGradient(0, yc - r, 0, yc + r);
    g.addColorStop(0, "#07110f");
    g.addColorStop(pipe.onCeiling ? 0.7 : 0.3, "#1d3a37");
    g.addColorStop(1, "#050c0b");
    for (const [a, b] of segments(walls, pipe.z)) {
      if (b <= a) continue;
      ctx.fillStyle = g;
      ctx.fillRect(a, yc - r, b - a, r * 2);
      const lit = ctx.createLinearGradient(a, 0, b, 0);
      const fx = (fan.x - a) / Math.max(1, b - a);
      lit.addColorStop(0, alpha(LIGHT.warm, 0));
      lit.addColorStop(Math.min(1, Math.max(0, fx)), alpha(LIGHT.warm, 0.5));
      lit.addColorStop(1, alpha(LIGHT.warm, 0.04));
      ctx.fillStyle = lit;
      ctx.fillRect(a, pipe.onCeiling ? yc + r * 0.35 : yc - r * 0.55, b - a, Math.max(0.5, r * 0.2));
      const step = 46 * s;
      const offset = ((-scroll * s) % step + step) % step;
      for (let x = a + offset; x < b; x += step) {
        ctx.fillStyle = "#040a09";
        ctx.fillRect(x, yc - r - 0.6, 2.2 * s, r * 2 + 1.2);
      }
    }
  }
}

// Slack cables hung from the ceiling between two partitions, at mid depth: they silhouette against the fan.
export function drawCables(ctx: Ctx, walls: readonly WallState[], fan: Fan): void {
  const z = 0.45;
  const s = depthScale(z);
  const top = project(0, VIEW.ceiling, z).y + 3;
  segments(walls, z).forEach(([a, b]) => {
    const near = proximity((a + b) / 2, fan.y, fan, 240);
    const sag = 16 + near * 60;
    const x0 = Math.max(a + 8 * s, -20);
    const x1 = Math.min(b - 8 * s, VIEW.width + 60);
    if (x1 - x0 < 30) return;
    for (const [dy, extra, width] of [[0, 0, 1.7], [4, 16, 1.2]] as const) {
      ctx.beginPath();
      ctx.moveTo(x0, top + dy);
      ctx.quadraticCurveTo((x0 + x1) / 2, top + dy + (sag + extra) * 2, x1, top + dy);
      ctx.lineWidth = width;
      ctx.strokeStyle = "#040908";
      ctx.stroke();
      const lit = proximity((x0 + x1) / 2, top + sag, fan, 200);
      if (lit <= 0) continue;
      ctx.beginPath();
      ctx.moveTo(x0, top + dy - 0.6);
      ctx.quadraticCurveTo((x0 + x1) / 2, top + dy - 0.6 + (sag + extra) * 2, x1, top + dy - 0.6);
      ctx.lineWidth = 0.5;
      ctx.strokeStyle = alpha(LIGHT.warm, 0.5 * lit);
      ctx.stroke();
    }
  });
}

function rivets(ctx: Ctx, x: number, y0: number, y1: number, lit: number): void {
  for (let y = y0 + 7; y < y1 - 4; y += 13) {
    ctx.fillStyle = "#030807";
    ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
    ctx.fillStyle = alpha(LIGHT.warm, 0.08 + lit * 0.25);
    ctx.fillRect(x + 0.1, y - 0.7, 0.6, 0.6);
  }
}

export function drawWallFront(ctx: Ctx, wall: WallState, fan: Fan, time: number): void {
  const x0 = wall.x;
  const x1 = wall.x + WALL_WIDTH;
  const glow = proximity(x1, (wall.gapTop + wall.gapBottom) / 2, fan, 240);
  const tint = wall.passed ? BRAND.mint : LIGHT.amber;
  for (const b of wallBlocks(wall)) {
    const towardsGap = b.y < wall.gapTop;
    const edgeY = towardsGap ? b.y + b.h : b.y;
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, "#040b0a");
    g.addColorStop(1, "#0a1817");
    ctx.fillStyle = g;
    ctx.fillRect(x0, b.y, WALL_WIDTH, b.h);
    const spill = ctx.createLinearGradient(0, edgeY, 0, edgeY + (towardsGap ? -22 : 22));
    spill.addColorStop(0, alpha(tint, 0.08 + glow * 0.1));
    spill.addColorStop(1, alpha(tint, 0));
    ctx.fillStyle = spill;
    ctx.fillRect(x0, b.y, WALL_WIDTH, b.h);
    for (let y = b.y + 46; y < b.y + b.h - 10; y += 58) {
      ctx.fillStyle = alpha("#000000", 0.55);
      ctx.fillRect(x0, y, WALL_WIDTH, 0.9);
      ctx.fillStyle = alpha(SHADE.sage, 0.09);
      ctx.fillRect(x0, y + 0.9, WALL_WIDTH, 0.5);
    }
    ctx.fillStyle = alpha(LIGHT.coolRim, 0.12);
    ctx.fillRect(x0, b.y, 0.7, b.h);
    rivets(ctx, x0 + 2.4, b.y, b.y + b.h, 0);
    rivets(ctx, x1 - 2.4, b.y, b.y + b.h, glow);
    const rim = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    rim.addColorStop(0, alpha(LIGHT.rim, towardsGap ? 0.04 : 0.55 * glow + 0.1));
    rim.addColorStop(1, alpha(LIGHT.rim, towardsGap ? 0.55 * glow + 0.1 : 0.04));
    ctx.fillStyle = rim;
    ctx.fillRect(x1 - 0.9, b.y, 0.9, b.h);
    const lipY = towardsGap ? edgeY - 4 : edgeY;
    ctx.fillStyle = "#0f2120";
    ctx.fillRect(x0, lipY, WALL_WIDTH, 4);
    ctx.fillStyle = alpha(SHADE.sage, 0.18);
    ctx.fillRect(x0, towardsGap ? lipY : lipY + 3.4, WALL_WIDTH, 0.6);
  }
  const pulse = 0.85 + 0.15 * Math.sin(time * 4);
  const strip = wall.passed ? BRAND.mint : LIGHT.warm;
  ctx.fillStyle = alpha(strip, 0.95 * pulse);
  ctx.fillRect(x0 + 4, wall.gapTop - 1.6, WALL_WIDTH - 8, 1.2);
  ctx.fillRect(x0 + 4, wall.gapBottom + 0.4, WALL_WIDTH - 8, 1.2);
  ctx.save();
  ctx.font = "800 15px Manrope";
  ctx.textAlign = "center";
  ctx.fillStyle = alpha(BRAND.mint, 0.12);
  ctx.fillText(wall.label, x0 + WALL_WIDTH / 2, wall.gapBottom + 36);
  ctx.restore();
}

// A caged bulkhead lamp on the back wall: the cool counter-light to the warm fan.
export function drawLamp(ctx: Ctx, at: Pt): void {
  const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, 60);
  glow.addColorStop(0, alpha(LIGHT.coolRim, 0.42));
  glow.addColorStop(0.2, alpha(LIGHT.coolRim, 0.14));
  glow.addColorStop(1, alpha(LIGHT.coolRim, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(at.x - 60, at.y - 60, 120, 120);
  ctx.fillStyle = "#06100e";
  ctx.fillRect(at.x - 2.5, at.y - 9.5, 5, 3);
  ellipsePath(ctx, at.x, at.y, 5.4, 4);
  ctx.fillStyle = "#cffff0";
  ctx.fill();
  ellipsePath(ctx, at.x, at.y, 5.4, 4);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = "#0a1816";
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(at.x - 1.8, at.y - 3.8);
  ctx.lineTo(at.x - 1.8, at.y + 3.8);
  ctx.moveTo(at.x + 1.8, at.y - 3.8);
  ctx.lineTo(at.x + 1.8, at.y + 3.8);
  ctx.moveTo(at.x - 5.4, at.y);
  ctx.lineTo(at.x + 5.4, at.y);
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

export function drawStencil(ctx: Ctx, text: string, at: Pt): void {
  ctx.save();
  ctx.font = "800 11px Manrope";
  ctx.textAlign = "left";
  ctx.fillStyle = alpha(BRAND.mint, 0.1);
  ctx.fillText(text, at.x, at.y);
  ctx.restore();
}

export { backWallX };
