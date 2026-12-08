// Character marks that belong to the rig: the impact flash of a crash, dizzy stars.
// Particles and screen effects live in the engine host, not here.

import { GOLD, INK } from "../palette";
import { burst, sparkle, type Ctx } from "../kit";

/** Jagged impact flash where a character met a wall. */
export function drawImpact(ctx: Ctx, x: number, y: number, r: number): void {
  const outer = new Path2D();
  const n = 9;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + 0.2;
    const rr = i % 2 === 0 ? r * (0.85 + 0.15 * Math.sin(i * 2.3)) : r * 0.55;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) outer.moveTo(px, py);
    else outer.lineTo(px, py);
  }
  outer.closePath();
  ctx.save();
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = r * 0.12;
  ctx.stroke(outer);
  ctx.fillStyle = "#ffffff";
  ctx.fill(outer);
  ctx.fillStyle = GOLD.light;
  ctx.fill(burst(x, y, r * 0.52, 9, 0.5, 0.2));
  ctx.restore();
}

/** Stars circling a head after a crash. */
export function drawDizzyStars(ctx: Ctx, x: number, y: number, t: number, scale = 1): void {
  ctx.save();
  ctx.lineJoin = "round";
  for (let i = 0; i < 3; i++) {
    const a = t * 3 + (i * Math.PI * 2) / 3;
    const p = sparkle(x + Math.cos(a) * 80 * scale, y + Math.sin(a) * 22 * scale, 18 * scale, 0.22);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8 * scale;
    ctx.stroke(p);
    ctx.fillStyle = GOLD.base;
    ctx.fill(p);
  }
  ctx.restore();
}
