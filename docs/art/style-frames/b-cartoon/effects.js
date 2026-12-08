// Motion and money: speed lines, banknotes in the wake, coins, sparkles.

import { INK, BILL, BRAND, GOLD } from "./palette.js";
import { toon, roundRect, ellipse, sparkle, inked } from "./draw-kit.js";
import { coin } from "./duct.js";

/** Banknote with the tonfa emblem. `flip` in [-1, 1] squashes it as it tumbles. */
export function bill(ctx, x, y, a, flip, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.scale(s * Math.max(0.18, Math.abs(flip)), s);
  const p = roundRect(-40, -22, 80, 44, 6);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6 / s;
  ctx.stroke(p);
  toon(ctx, p, { ramp: BILL, shade: [0, 8], light: [0, 4] });
  ctx.strokeStyle = BRAND.green;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-33, -15, 66, 30);
  inked(ctx, ellipse(0, 0, 13, 11), "#ffffff", 2.5);
  ctx.fillStyle = BRAND.green;
  ctx.fillRect(-7, -3, 14, 4);
  ctx.fillStyle = BRAND.baton;
  ctx.fillRect(-4, 0, 4, 7);
  ctx.fillStyle = BRAND.green;
  ctx.font = "800 11px Manrope, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("B", -26, -4);
  ctx.fillText("B", 26, 12);
  ctx.restore();
}

/** Horizontal wind streaks trailing behind a point. */
export function speedLines(ctx, x, y, t) {
  const lines = [
    [0, -170, 110], [-20, -95, 170], [-10, -20, 130], [-30, 55, 190], [0, 120, 120], [-40, 185, 90],
  ];
  ctx.save();
  ctx.lineCap = "round";
  lines.forEach(([dx, dy, len], i) => {
    const shift = ((t * 900 + i * 70) % 60) - 30;
    const x0 = x + dx + shift;
    const edge = ctx.createLinearGradient(x0, 0, x0 - len, 0);
    edge.addColorStop(0, "rgba(150,112,58,0.35)");
    edge.addColorStop(1, "rgba(150,112,58,0)");
    const core = ctx.createLinearGradient(x0, 0, x0 - len, 0);
    core.addColorStop(0, "rgba(255,255,255,1)");
    core.addColorStop(1, "rgba(255,255,255,0)");
    ctx.beginPath();
    ctx.moveTo(x0, y + dy);
    ctx.lineTo(x0 - len, y + dy);
    ctx.strokeStyle = edge;
    ctx.lineWidth = 15;
    ctx.stroke();
    ctx.strokeStyle = core;
    ctx.lineWidth = 9;
    ctx.stroke();
  });
  ctx.restore();
}

/** Puffs of air pushed down by the rotor. */
export function puffs(ctx, x, y, n, s = 1) {
  for (let i = 0; i < n; i++) {
    const c = i - (n - 1) / 2;
    const px = x + c * 50 * s;
    const py = y - Math.abs(c) * 12 * s;
    const r = (26 - Math.abs(c) * 5) * s;
    const p = ellipse(px, py, r * 1.25, r);
    ctx.strokeStyle = "rgba(150,112,58,0.45)";
    ctx.lineWidth = 8 * s;
    ctx.stroke(p);
    ctx.fillStyle = "#ffffff";
    ctx.fill(p);
  }
}

/** Boost: puffs pushed down by the rotor and short upward motion streaks. */
export function boostFx(ctx, x, y, s = 1) {
  ctx.save();
  ctx.lineCap = "round";
  for (const [dx, dy, len] of [[-110, -150, 80], [110, -170, 95], [-80, -60, 60], [92, -70, 70]]) {
    const g = ctx.createLinearGradient(0, y + dy * s, 0, y + (dy + len) * s);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    const e = ctx.createLinearGradient(0, y + dy * s, 0, y + (dy + len) * s);
    e.addColorStop(0, "rgba(150,112,58,0.4)");
    e.addColorStop(1, "rgba(150,112,58,0)");
    ctx.beginPath();
    ctx.moveTo(x + dx * s, y + dy * s);
    ctx.lineTo(x + dx * s, y + (dy + len) * s);
    ctx.strokeStyle = e;
    ctx.lineWidth = 15 * s;
    ctx.stroke();
    ctx.strokeStyle = g;
    ctx.lineWidth = 9 * s;
    ctx.stroke();
  }
  ctx.restore();
  puffs(ctx, x, y, 3, s);
}

export function goldSparkle(ctx, x, y, r) {
  const p = sparkle(x, y, r);
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(3, r * 0.22);
  ctx.lineJoin = "round";
  ctx.stroke(p);
  ctx.fillStyle = GOLD.light;
  ctx.fill(p);
}

export function whiteSparkle(ctx, x, y, r) {
  ctx.fillStyle = "#ffffff";
  ctx.fill(sparkle(x, y, r));
}

export { coin };
