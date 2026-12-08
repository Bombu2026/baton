// The thrown baton and the aim. The baton is the hero of the frame: it spins with readable
// motion arcs, leaves a white and mint ribbon, and casts a shadow that travels to the box.

import { BRAND, CORAL, GOLD, INK, SLEEVE, drawBatonLying, drawBatonSpin, ellipse, inked, inkText, roundRect, type Ctx } from "@baton/art";
import type { AimPreview } from "./aim";
import { launchFor, POWER_MAX } from "./rules-physics";
import { FAR_LEN, FLOOR_Y, LX, LY, NEAR_LEN, type BatonView } from "./view";

const A = 3;
const TRAIL_POINTS = 14;
const CEO_FLOOR = 636;

export interface Trail {
  push(x: number, y: number, length: number): void;
  clear(): void;
  draw(ctx: Ctx): void;
}

/** Last positions of the baton, newest last, drawn as a tapering ribbon. */
export function createTrail(): Trail {
  const xs: number[] = [];
  const ys: number[] = [];
  const ws: number[] = [];
  return {
    push(x, y, length) {
      xs.push(x);
      ys.push(y);
      ws.push(length);
      if (xs.length > TRAIL_POINTS) {
        xs.shift();
        ys.shift();
        ws.shift();
      }
    },
    clear() {
      xs.length = 0;
      ys.length = 0;
      ws.length = 0;
    },
    draw(ctx) {
      const n = xs.length - 1;
      if (n < 3) return;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const [color, widthK, alphaK] of [[SLEEVE.light, 0.26, 0.5], ["#ffffff", 0.14, 0.85]] as const) {
        for (let i = 1; i < n; i++) {
          const k = i / (n - 1);
          ctx.globalAlpha = k * k * alphaK;
          ctx.strokeStyle = color;
          ctx.lineWidth = (ws[i] ?? 0) * A * widthK * k;
          ctx.beginPath();
          ctx.moveTo((xs[i - 1] ?? 0) * A, (ys[i - 1] ?? 0) * A);
          ctx.lineTo((xs[i] ?? 0) * A, (ys[i] ?? 0) * A);
          ctx.stroke();
        }
      }
      ctx.restore();
    },
  };
}

/** Shadow on the carpet under a flying baton: it slides from the CEO's feet to the box floor. */
export function drawFlightShadow(ctx: Ctx, b: BatonView): void {
  if (b.mode !== "flying") return;
  const depth = (NEAR_LEN - b.length) / (NEAR_LEN - FAR_LEN);
  const floor = CEO_FLOOR + (FLOOR_Y + 4 - CEO_FLOOR) * Math.max(0, Math.min(1, depth));
  const height = Math.max(0, floor - b.y);
  const k = 1 / (1 + height / 160);
  ctx.fillStyle = `rgba(40,30,14,${0.28 * k})`;
  ctx.fill(ellipse(b.x * A, floor * A, b.length * A * 0.5 * k + 10, 12 * k + 4));
}

export function drawFlyingBaton(ctx: Ctx, b: BatonView): void {
  if (b.mode === "lying" || b.mode === "bouncing") {
    if (b.mode === "lying") {
      drawBatonLying(ctx, { x: b.x * A, y: b.y * A, length: b.length * A, facing: Math.cos(b.angle) >= 0 ? 1 : -1, line: 6 });
      return;
    }
  }
  const speed = Math.hypot(b.vx, b.vy);
  const stretch = Math.min(0.12, speed / 9000);
  ctx.save();
  ctx.translate(b.x * A, b.y * A);
  const heading = Math.atan2(b.vy, b.vx);
  ctx.rotate(heading);
  ctx.scale(1 + stretch, 1 - stretch * 0.6);
  ctx.rotate(-heading);
  const depth = Math.max(0, Math.min(1, (NEAR_LEN - b.length) / (NEAR_LEN - FAR_LEN)));
  drawBatonSpin(ctx, { x: 0, y: 0, angle: b.angle, length: b.length * A, pivot: "center", spin: b.spin * (1 - 0.8 * depth * depth), line: Math.max(5, b.length * 0.2) });
  ctx.restore();
}

/** Dotted launch direction from the release point, its length set by the power. */
export function drawAim(ctx: Ctx, aim: AimPreview, t: number): void {
  const k = aim.power / POWER_MAX;
  const launch = launchFor(aim.aim, aim.power, 0);
  const len = Math.hypot(launch.vx, launch.vy);
  const ux = launch.vx / len;
  const uy = launch.vy / len;
  const reach = (40 + 120 * k) * A;
  const x0 = LX * A;
  const y0 = LY * A;
  const color = k > 0.85 ? CORAL.base : k > 0.55 ? GOLD.base : BRAND.baton;
  ctx.save();
  ctx.strokeStyle = "rgba(10,28,21,0.35)";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(x0, y0, 70, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.stroke();
  const dots = 9;
  const flow = (t * 2.2) % 1;
  for (let i = 0; i < dots; i++) {
    const u = (i + flow) / dots;
    const r = 7 + u * 7;
    const x = x0 + ux * (60 + reach * u);
    const y = y0 + uy * (60 + reach * u);
    ctx.globalAlpha = 0.35 + 0.65 * u;
    inked(ctx, ellipse(x, y, r, r), i === dots - 1 ? color : "#ffffff", 4);
  }
  ctx.globalAlpha = 1;
  const tipX = x0 + ux * (80 + reach);
  const tipY = y0 + uy * (80 + reach);
  const a = Math.atan2(uy, ux);
  const head = new Path2D();
  head.moveTo(tipX + Math.cos(a) * 30, tipY + Math.sin(a) * 30);
  head.lineTo(tipX + Math.cos(a + 2.45) * 26, tipY + Math.sin(a + 2.45) * 26);
  head.lineTo(tipX + Math.cos(a - 2.45) * 26, tipY + Math.sin(a - 2.45) * 26);
  head.closePath();
  inked(ctx, head, color, 6);
  const px = tipX + Math.cos(a) * 46 + (ux >= 0 ? 52 : -52);
  const py = tipY + Math.sin(a) * 46;
  inked(ctx, roundRect(px - 58, py - 26 + 5, 116, 50, 25), INK, 0);
  inked(ctx, roundRect(px - 58, py - 26, 116, 50, 25), BRAND.forestRaised, 5);
  inkText(ctx, { text: `${Math.round(k * 100)}%`, x: px, y: py + 10, size: 28, fill: color, line: 0 });
  ctx.restore();
}
