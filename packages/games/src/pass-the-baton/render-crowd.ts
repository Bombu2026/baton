// Live bleachers: the colleagues in the stands bob while they wait, jump with their arms up
// on a clean handoff, clutch their heads when the baton hits the track, and run a stadium
// wave on a hot streak. Their sign counts the streak. Art units.

import { CLOTH, FRAME, HAIR, INK, PANEL, SKIN, ellipse, hash01, inked, itemsInRange, label, roundRect, shaded, tone, type Ctx } from "@baton/art";

export interface CrowdMood {
  /** 0..1: jumping for joy. */
  readonly cheer: number;
  /** 0..1: hands on heads. */
  readonly dismay: number;
  /** Current streak: drives the wave and the sign. */
  readonly streak: number;
}

const SEGMENT = 1200;
const WIDTH = 600;
const PER_ROW = 9;
const ROWS = 3;
const CROWD_SKIN = [SKIN.porcelain, SKIN.sand, SKIN.olive, SKIN.umber, SKIN.ebony];
const CROWD_TOP = [CLOTH.mintHoodie, CLOTH.mustard, CLOTH.coral, CLOTH.denim, CLOTH.teal, CLOTH.plum, CLOTH.cream];
const CROWD_HAIR = [HAIR.ink, HAIR.chestnut, HAIR.copper, HAIR.black, HAIR.silver];
const WAVE_FROM = 5;

interface Fan {
  readonly x: number;
  readonly y: number;
  readonly h: number;
}

function arms(ctx: Ctx, px: number, y: number, lift: number, up: number, head: number, color: string): void {
  const reach = 30 + 14 * up;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(px + side * 14, y - 30 - lift);
    if (head > 0.5) ctx.lineTo(px + side * 16, y - 66 - lift);
    else ctx.lineTo(px + side * (18 + 8 * up), y - 30 - lift - reach);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.stroke();
}

function fan(ctx: Ctx, f: Fan, t: number, mood: CrowdMood): void {
  const skin = CROWD_SKIN[Math.floor(f.h * 5)] ?? SKIN.sand;
  const top = CROWD_TOP[Math.floor(hash01(f.h * 1000) * CROWD_TOP.length)] ?? CLOTH.cream;
  const hair = CROWD_HAIR[Math.floor(hash01(f.h * 777) * CROWD_HAIR.length)] ?? HAIR.ink;
  const phase = f.h * 12;
  const wave = mood.streak >= WAVE_FROM ? Math.max(0, Math.sin(f.x * 0.011 - t * 6)) : 0;
  const jump = mood.cheer * Math.abs(Math.sin(t * 9 + phase)) * 24 + wave * 22;
  const lift = Math.sin(t * 2.4 + phase) * 2 + jump - mood.dismay * 5;
  const up = Math.max(mood.cheer, wave, f.h > 0.6 ? 0.4 + 0.3 * Math.sin(t * 4 + phase) : 0);
  const y = f.y;
  const px = f.x;
  if (up > 0.2 || mood.dismay > 0.5) arms(ctx, px, y, lift, up, mood.dismay, top.base);
  shaded(ctx, roundRect(px - 20, y - 40 - lift, 40, 42, 14), tone(top, 4), 6, 0);
  shaded(ctx, ellipse(px, y - 58 - lift, 18, 18), tone(skin, 4), 6, 0);
  ctx.fillStyle = hair.base;
  ctx.fill(ellipse(px - 2, y - 70 - lift, 17, 8));
  ctx.fillStyle = INK;
  const eyes = mood.dismay > 0.5 ? 3.6 : 2.4;
  ctx.fill(ellipse(px + 5, y - 58 - lift, eyes, eyes + 0.8));
  ctx.fill(ellipse(px + 13, y - 59 - lift, eyes * 0.85, eyes + 0.6));
  if (up > 0.5 || mood.dismay > 0.5) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    if (mood.dismay > 0.5) ctx.arc(px + 9, y - 46 - lift, 4, Math.PI + 0.3, -0.3);
    else ctx.arc(px + 9, y - 50 - lift, 4, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
}

function bleachers(ctx: Ctx, x: number, base: number, i: number, t: number, mood: CrowdMood): void {
  for (let r = 0; r < ROWS; r++) {
    const y = base - 40 - r * 70;
    inked(ctx, roundRect(x, y, WIDTH, 22, 4), r % 2 ? FRAME.base : FRAME.shade, 5);
    for (let k = 0; k < PER_ROW; k++) {
      const h = hash01(i * 101 + r * 13 + k);
      if (h < 0.15) continue;
      fan(ctx, { x: x + 30 + k * 64 + (r % 2) * 20, y, h }, t, mood);
    }
  }
  const sign = mood.streak >= 3 ? `x${mood.streak} STREAK!` : "GO TEAM BATON!";
  const bob = mood.cheer * Math.abs(Math.sin(t * 8)) * 10;
  inked(ctx, roundRect(x + 150, base - 330 - bob, 300, 70, 10), mood.streak >= 3 ? "#d8a032" : PANEL.base, 6);
  label(ctx, sign, x + 300, base - 284 - bob, { size: 28, color: "#ffffff", tracking: 2 });
}

/** Every bleacher in view. `left` is the campus plane's world x at the screen's left edge. */
export function drawCrowds(ctx: Ctx, left: number, base: number, t: number, mood: CrowdMood, hasBleachers: (i: number) => boolean): void {
  for (const i of itemsInRange(left, left + 1080, SEGMENT, 0)) {
    if (!hasBleachers(i)) continue;
    const x = i * SEGMENT + 80 - left;
    if (x > 1080 || x + WIDTH < 0) continue;
    bleachers(ctx, x, base, i, t, mood);
  }
}
