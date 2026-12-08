import { alpha, ellipsePath, type Ctx, type Pt } from "./canvas";
import { BRAND, TONFA_COLORS } from "./palette";

// The brand tonfa: a white shaft with a mint side grip near one end. As a rotor it spins around the grip.
export const TONFA = {
  long: 31,
  short: 10,
  shaftWidth: 5.2,
  gripLength: 13,
  gripWidth: 4,
  knob: 2.9,
} as const;

export interface RotorSpec {
  readonly angle: number;
  readonly spin: number;
  readonly tilt: number;
  readonly flat: number;
}

interface Frame {
  readonly hub: Pt;
  readonly ux: Pt;
  readonly uy: Pt;
}

function frameOf(hub: Pt, tilt: number): Frame {
  return { hub, ux: { x: Math.cos(tilt), y: Math.sin(tilt) }, uy: { x: -Math.sin(tilt), y: Math.cos(tilt) } };
}

function at(f: Frame, u: number, v: number): Pt {
  return { x: f.hub.x + u * f.ux.x + v * f.uy.x, y: f.hub.y + u * f.ux.y + v * f.uy.y };
}

function shaftEnds(f: Frame, angle: number, flat: number): readonly [Pt, Pt] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [at(f, -c * TONFA.short, -s * TONFA.short * flat), at(f, c * TONFA.long, s * TONFA.long * flat)];
}

function line(ctx: Ctx, a: Pt, b: Pt, width: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.stroke();
}

function shiftTowardsTop(a: Pt, b: Pt, amount: number): Pt {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const sign = ny > 0 ? -1 : 1;
  return { x: nx * amount * sign, y: ny * amount * sign };
}

export function drawShaft(ctx: Ctx, a: Pt, b: Pt, width: number): void {
  const off = shiftTowardsTop(a, b, width * 0.14);
  const hi = shiftTowardsTop(a, b, width * 0.24);
  line(ctx, a, b, width, TONFA_COLORS.shaftShade);
  line(ctx, { x: a.x + off.x, y: a.y + off.y }, { x: b.x + off.x, y: b.y + off.y }, width * 0.74, TONFA_COLORS.shaft);
  line(ctx, { x: a.x + hi.x, y: a.y + hi.y }, { x: b.x + hi.x, y: b.y + hi.y }, width * 0.26, TONFA_COLORS.shaftHighlight);
}

export function drawGripBar(ctx: Ctx, top: Pt, bottom: Pt): void {
  line(ctx, top, bottom, TONFA.gripWidth, TONFA_COLORS.gripShade);
  const dx = bottom.x - top.x;
  const dy = bottom.y - top.y;
  const len = Math.hypot(dx, dy) || 1;
  const side = { x: (dy / len) * -0.7, y: (-dx / len) * -0.7 };
  line(ctx, { x: top.x - side.x * 0.3, y: top.y - side.y * 0.3 }, { x: bottom.x - side.x * 0.3, y: bottom.y - side.y * 0.3 }, TONFA.gripWidth * 0.62, TONFA_COLORS.grip);
  line(ctx, { x: top.x + side.x, y: top.y + side.y }, { x: bottom.x + side.x, y: bottom.y + side.y }, TONFA.gripWidth * 0.22, TONFA_COLORS.gripLight);
  ellipsePath(ctx, bottom.x, bottom.y, TONFA.knob, TONFA.knob * 0.8, Math.atan2(dy, dx));
  ctx.fillStyle = TONFA_COLORS.gripShade;
  ctx.fill();
  ellipsePath(ctx, bottom.x + side.x * 0.6, bottom.y + side.y * 0.6 - 0.3, TONFA.knob * 0.55, TONFA.knob * 0.4, Math.atan2(dy, dx));
  ctx.fillStyle = TONFA_COLORS.grip;
  ctx.fill();
}

// Grip goes down the rotor axis. Drawn before the body so the paw closes over it.
export function drawRotorGrip(ctx: Ctx, hub: Pt, spec: RotorSpec): void {
  const f = frameOf(hub, spec.tilt);
  drawGripBar(ctx, at(f, 0, 0), at(f, 0, TONFA.gripLength));
}

// Spinning rotor: a faint disc, a brighter near rim, and a swoosh trailing the tip. No outline: it read as a halo.
function drawDisc(ctx: Ctx, f: Frame, spec: RotorSpec): void {
  const strength = Math.min(1, spec.spin);
  const rx = TONFA.long;
  const ry = TONFA.long * spec.flat;
  ctx.save();
  ctx.translate(f.hub.x, f.hub.y);
  ctx.rotate(spec.tilt);
  ctx.scale(1, spec.flat);
  const g = ctx.createRadialGradient(0, 0, TONFA.short * 0.8, 0, 0, rx);
  g.addColorStop(0, alpha(BRAND.white, 0));
  g.addColorStop(0.7, alpha(BRAND.mint, 0.07 * strength));
  g.addColorStop(0.94, alpha(BRAND.white, 0.2 * strength));
  g.addColorStop(1, alpha(BRAND.white, 0));
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(f.hub.x, f.hub.y);
  ctx.rotate(spec.tilt);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.ellipse(0, 0, rx - 1, ry - 0.2, 0, 0.15, Math.PI - 0.15);
  ctx.lineWidth = 1;
  ctx.strokeStyle = alpha(BRAND.white, 0.32 * strength);
  ctx.stroke();
  const steps = 7;
  const sweep = 0.9 + 0.5 * Math.min(1.8, spec.spin);
  for (let i = 0; i < steps; i += 1) {
    const a0 = spec.angle - sweep * (1 - i / steps);
    const a1 = spec.angle - sweep * (1 - (i + 1) / steps);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx - 0.6, ry - 0.1, 0, a0, a1);
    ctx.lineWidth = 0.6 + (2.4 * (i + 1)) / steps;
    ctx.strokeStyle = alpha(BRAND.white, (0.06 + 0.6 * ((i + 1) / steps) ** 2) * strength);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGhosts(ctx: Ctx, f: Frame, spec: RotorSpec): void {
  const [a, b] = shaftEnds(f, spec.angle - 0.28, spec.flat);
  line(ctx, a, b, TONFA.shaftWidth * 0.85, alpha(BRAND.white, 0.16 * Math.min(1, spec.spin)));
}

export function drawRotorTop(ctx: Ctx, hub: Pt, spec: RotorSpec): void {
  const f = frameOf(hub, spec.tilt);
  if (spec.spin > 0) {
    drawDisc(ctx, f, spec);
    drawGhosts(ctx, f, spec);
  }
  const [a, b] = shaftEnds(f, spec.angle, spec.flat);
  drawShaft(ctx, a, b, TONFA.shaftWidth);
  ellipsePath(ctx, hub.x, hub.y + 0.3, TONFA.gripWidth * 0.62, TONFA.gripWidth * 0.42, spec.tilt);
  ctx.fillStyle = TONFA_COLORS.grip;
  ctx.fill();
}

// Static tonfa, for the crash pose and the logo-like close-ups.
export function drawTonfaStatic(ctx: Ctx, origin: Pt, angle: number, scale = 1): void {
  ctx.save();
  ctx.translate(origin.x, origin.y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  drawGripBar(ctx, { x: 0, y: 0 }, { x: 0, y: TONFA.gripLength });
  drawShaft(ctx, { x: -TONFA.short, y: 0 }, { x: TONFA.long, y: 0 }, TONFA.shaftWidth);
  ellipsePath(ctx, 0, 0.3, TONFA.gripWidth * 0.62, TONFA.gripWidth * 0.42);
  ctx.fillStyle = TONFA_COLORS.grip;
  ctx.fill();
  ctx.restore();
}
