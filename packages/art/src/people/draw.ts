// Draws a staff member from a look and a pose. (x, y) is the ground point under the hips.

import { CLOTH, CORAL, GOLD, INK, NOTE_MINT, PAPER, SHIRT, SUIT, type Ramp } from "../palette";
import { IDENTITY, mat, mul, type Mat, type Vec } from "../geom";
import { capsule, drawFigure, ellipse, memo, roundRect, smoothClosed, tone, toneRim, type Ctx, type Part } from "../kit";
import { drawBaton, drawBatonLying } from "../baton";
import type { CeoExpression } from "../ceo/face";
import { hipHeight, type Build, type EmployeeLook } from "./looks";
import type { ArmPose, HandShape, LegPose, StaffPose } from "./rig";
import { staffHeadParts } from "./head";

const LINES = { outer: 11, inner: 4.5 } as const;
export const STAFF_BATON_LENGTH = 140;

export interface StaffDrawOptions {
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
  readonly look: EmployeeLook;
  readonly pose: StaffPose;
  readonly expression?: CeoExpression;
  readonly blink?: number;
  readonly facing?: 1 | -1;
  /** Draw the baton in the pose's holding hand. */
  readonly baton?: boolean;
}

function torsoPath(b: Build): Path2D {
  const H = b.torsoH;
  const S = b.shoulder;
  const W = b.waist;
  const B = b.belly;
  const p = new Path2D();
  p.moveTo(-S * 0.92, -H + 6);
  p.quadraticCurveTo(-S * 0.6, -H - 4, 0, -H - 3);
  p.quadraticCurveTo(S * 0.62, -H - 4, S * 0.94, -H + 6);
  p.bezierCurveTo(S + B * 0.3, -H * 0.62, W + B, -H * 0.3, W, 4);
  p.quadraticCurveTo(0, 13, -W, 4);
  p.bezierCurveTo(-W - 3, -H * 0.3, -S - 3, -H * 0.62, -S * 0.92, -H + 6);
  p.closePath();
  return p;
}

const sneaker = memo(() => smoothClosed([[-11, -5], [-13, 7], [-5, 12], [24, 12], [32, 7], [27, -1], [10, -6]]));
const dressShoe = memo(() => smoothClosed([[-10, -5], [-12, 7], [-4, 11], [22, 11], [30, 7], [24, -1], [8, -5]]));

function legParts(look: EmployeeLook, hip: Vec, leg: LegPose): Part[] {
  const b = look.build;
  const kx = hip[0] + Math.cos(leg.thigh) * b.thigh;
  const ky = hip[1] + Math.sin(leg.thigh) * b.thigh;
  const ax = kx + Math.cos(leg.shin) * b.shin;
  const ay = ky + Math.sin(leg.shin) * b.shin;
  const pants = tone(look.trousers, 6);
  const sneakers = look.shoes === CLOTH.sneaker;
  return [
    { path: capsule(hip[0], hip[1], kx, ky, b.legR + 1, b.legR), m: IDENTITY, tone: pants },
    { path: capsule(kx, ky, ax, ay, b.legR, b.legR * 0.9), m: IDENTITY, tone: pants },
    {
      path: sneakers ? sneaker() : dressShoe(),
      m: mat(ax, ay, leg.foot, 1.15),
      tone: tone(look.shoes, 5),
      detail: (ctx) => {
        if (sneakers) {
          ctx.fillStyle = NOTE_MINT.shade;
          ctx.fillRect(-14, 6, 48, 4);
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-13, 6);
          ctx.lineTo(33, 6);
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(255,255,255,0.7)";
          ctx.fill(ellipse(16, 1, 6, 2.4, -0.15));
        }
      },
    },
  ];
}

function sleeveRamp(look: EmployeeLook): Ramp {
  if (look.top === "vest") return look.inner;
  if (look.top === "shirt") return look.inner;
  return look.topRamp;
}

interface ArmParts {
  readonly sleeve: Part[];
  readonly hand: Part[];
  readonly handAt: Vec;
  readonly forearm: number;
}

function handPart(look: EmployeeLook, x: number, y: number, a: number, shape: HandShape, m: Mat): Part[] {
  const skin = tone(look.skin, 4);
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  if (shape === "open") {
    return [
      { path: capsule(x - sa * 7, y + ca * 7, x - sa * 7 + ca * 9, y + ca * 7 + sa * 9, 4.2), m, tone: skin },
      { path: ellipse(x + ca * 4, y + sa * 4, 14, 11, a), m, tone: skin },
    ];
  }
  return [
    {
      path: ellipse(x, y, 13, 12, a),
      m,
      tone: skin,
      detail:
        shape === "grip"
          ? (ctx) => {
              ctx.strokeStyle = look.skin.deep;
              ctx.lineWidth = 2.4;
              ctx.lineCap = "round";
              for (const k of [-3, 3]) {
                ctx.beginPath();
                ctx.moveTo(x + ca * k - sa * 7, y + sa * k + ca * 7);
                ctx.lineTo(x + ca * (k + 2) + sa * 6, y + sa * (k + 2) - ca * 6);
                ctx.stroke();
              }
            }
          : undefined,
    },
  ];
}

function armParts(look: EmployeeLook, shoulder: Vec, arm: ArmPose, m: Mat): ArmParts {
  const b = look.build;
  const ex = shoulder[0] + Math.cos(arm.upper) * b.upperArm;
  const ey = shoulder[1] + Math.sin(arm.upper) * b.upperArm;
  const wx = ex + Math.cos(arm.lower) * b.forearm;
  const wy = ey + Math.sin(arm.lower) * b.forearm;
  const hx = wx + Math.cos(arm.lower) * 8;
  const hy = wy + Math.sin(arm.lower) * 8;
  const sleeve = tone(sleeveRamp(look), 5);
  const parts: Part[] = [{ path: capsule(shoulder[0], shoulder[1], ex, ey, b.armR + 1.5, b.armR), m, tone: sleeve }];
  if (look.shortSleeves) {
    parts.push({ path: capsule(ex, ey, wx, wy, b.armR * 0.82, b.armR * 0.72), m, tone: tone(look.skin, 4) });
    parts.push({ path: capsule(shoulder[0], shoulder[1], ex * 0.45 + shoulder[0] * 0.55, ey * 0.45 + shoulder[1] * 0.55, b.armR + 3), m, tone: sleeve });
  } else {
    parts.push({ path: capsule(ex, ey, wx, wy, b.armR, b.armR * 0.9), m, tone: sleeve });
    const cuff = look.top === "blazer" ? look.inner : look.top === "hoodie" ? look.topRamp : SHIRT;
    parts.push({ path: capsule(wx - Math.cos(arm.lower) * 3, wy - Math.sin(arm.lower) * 3, wx, wy, b.armR * 0.95), m, tone: tone(cuff, 3) });
  }
  return { sleeve: parts, hand: handPart(look, hx, hy, arm.lower, arm.hand, m), handAt: [hx, hy], forearm: arm.lower };
}

function outfitDetail(look: EmployeeLook, bounce: number): (ctx: Ctx) => void {
  const b = look.build;
  const H = b.torsoH;
  return (ctx) => {
    ctx.strokeStyle = INK;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (look.top === "hoodie") {
      ctx.fillStyle = look.topRamp.shade;
      ctx.fillRect(-b.waist - 4, -9, b.waist * 2 + 10, 20);
      const pocket = roundRect(-b.waist * 0.2, -H * 0.36, b.waist * 1.1, H * 0.24, 8);
      ctx.fillStyle = look.topRamp.light;
      ctx.fill(pocket);
      ctx.lineWidth = 3;
      ctx.stroke(pocket);
      ctx.lineWidth = 2.6;
      for (const dx of [10, 18]) {
        ctx.beginPath();
        ctx.moveTo(dx, -H + 4);
        ctx.quadraticCurveTo(dx + 1 + bounce, -H + 18, dx + bounce * 2, -H + 28);
        ctx.stroke();
        ctx.fillStyle = PAPER.base;
        ctx.fill(roundRect(dx - 2 + bounce * 2, -H + 27, 4, 7, 2));
      }
    } else if (look.top === "vest") {
      ctx.fillStyle = SHIRT.base;
      ctx.beginPath();
      ctx.moveTo(-6, -H - 6);
      ctx.lineTo(28, -H - 6);
      ctx.lineTo(12, -H * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = look.accent.base;
      ctx.beginPath();
      ctx.moveTo(8, -H + 2);
      ctx.lineTo(16, -H + 2);
      ctx.lineTo(18, -H * 0.5);
      ctx.lineTo(12, -H * 0.42);
      ctx.lineTo(7, -H * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = look.topRamp.shade;
      ctx.fillRect(-b.waist - 6, -8, b.waist * 2 + b.belly + 12, 18);
      ctx.strokeStyle = look.topRamp.deep;
      ctx.lineWidth = 2;
      for (let x = -b.waist; x < b.waist + b.belly; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, -7);
        ctx.lineTo(x, 8);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 2.5;
      for (const [x, y] of [[-14, -40], [-24, -22], [-4, -22], [26, -30]] as const) {
        ctx.beginPath();
        ctx.moveTo(x, y - 8);
        ctx.lineTo(x + 7, y);
        ctx.lineTo(x, y + 8);
        ctx.lineTo(x - 7, y);
        ctx.closePath();
        ctx.stroke();
      }
    } else if (look.top === "blazer") {
      ctx.fillStyle = look.inner.base;
      ctx.beginPath();
      ctx.moveTo(-8, -H - 6);
      ctx.lineTo(26, -H - 6);
      ctx.lineTo(10, -H * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = look.topRamp.light;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-8, -H - 6);
      ctx.lineTo(10, -H * 0.36);
      ctx.lineTo(-2, -H * 0.42);
      ctx.lineTo(-16, -H + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = look.topRamp.shade;
      ctx.beginPath();
      ctx.moveTo(26, -H - 6);
      ctx.lineTo(10, -H * 0.36);
      ctx.lineTo(20, -H * 0.44);
      ctx.lineTo(32, -H + 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(10, -H * 0.36);
      ctx.lineTo(12, 6);
      ctx.stroke();
      for (const y of [-H * 0.28, -H * 0.1]) {
        ctx.fillStyle = GOLD.base;
        ctx.fill(ellipse(16, y, 3.6, 3.6));
        ctx.lineWidth = 2.2;
        ctx.stroke(ellipse(16, y, 3.6, 3.6));
      }
    } else {
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(10, -H);
      ctx.lineTo(14, 6);
      ctx.stroke();
      for (const y of [-H * 0.7, -H * 0.45, -H * 0.2]) {
        ctx.fillStyle = PAPER.shade;
        ctx.fill(ellipse(17, y, 2.6, 2.6));
      }
      const pocket = roundRect(20, -H * 0.72, 18, 16, 3);
      ctx.fillStyle = SHIRT.shade;
      ctx.fill(pocket);
      ctx.lineWidth = 2.4;
      ctx.stroke(pocket);
      for (const [dx, color] of [[24, SUIT.base], [30, CORAL.base]] as const) {
        ctx.fillStyle = color;
        ctx.fill(roundRect(dx, -H * 0.72 - 9, 4.5, 12, 2));
        ctx.stroke(roundRect(dx, -H * 0.72 - 9, 4.5, 12, 2));
      }
      ctx.lineWidth = 3;
      for (const x of [-b.shoulder * 0.55, b.shoulder * 0.45]) {
        ctx.fillStyle = look.accent.base;
        const strap = new Path2D();
        strap.moveTo(x - 4, -H - 4);
        strap.lineTo(x * 0.7 - 4 + (x > 0 ? b.belly * 0.4 : 0), 6);
        strap.lineTo(x * 0.7 + 4 + (x > 0 ? b.belly * 0.4 : 0), 6);
        strap.lineTo(x + 4, -H - 4);
        strap.closePath();
        ctx.fill(strap);
        ctx.stroke(strap);
      }
      ctx.fillStyle = look.trousers.base;
      ctx.fillRect(-b.waist - 8, -4, b.waist * 2 + b.belly + 16, 20);
      ctx.beginPath();
      ctx.moveTo(-b.waist - 8, -4);
      ctx.lineTo(b.waist + b.belly + 8, -4);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,250,235,0.0)";
  };
}

function hoodPart(look: EmployeeLook, m: Mat): Part[] {
  if (look.top !== "hoodie") return [];
  const H = look.build.torsoH;
  return [{ path: smoothClosed([[-30, -H - 6], [-20, -H - 16], [0, -H - 14], [12, -H - 4], [-4, -H + 6], [-26, -H + 4]]), m, tone: tone(look.topRamp, 4) }];
}

function lanyardParts(look: EmployeeLook, m: Mat, bounce: number): Part[] {
  if (!look.accessories.includes("lanyard")) return [];
  const H = look.build.torsoH;
  const strap = new Path2D();
  strap.moveTo(-2, -H - 4);
  strap.lineTo(12 + bounce, -H * 0.5);
  strap.lineTo(24, -H - 4);
  const bx = 12 + bounce * 1.5;
  const by = -H * 0.5;
  return [
    { path: strap, m, line: "inner", lineWidth: 3.4 },
    {
      path: roundRect(bx - 8, by - 2, 16, 20, 3),
      m,
      tone: tone(PAPER, 2),
      line: "inner",
      lineWidth: 2.8,
      detail: (ctx) => {
        ctx.fillStyle = NOTE_MINT.shade;
        ctx.fillRect(bx - 8, by - 2, 16, 6);
        ctx.fillStyle = CORAL.base;
        ctx.fill(ellipse(bx, by + 10, 3, 3));
      },
    },
  ];
}

/** Lowest point reached by the two ankles, for ground contact. */
function lowestAnkle(b: Build, legs: readonly LegPose[]): number {
  return Math.max(...legs.map((l) => Math.sin(l.thigh) * b.thigh + Math.sin(l.shin) * b.shin + Math.max(0, Math.sin(l.foot)) * 8));
}

export function drawEmployee(ctx: Ctx, o: StaffDrawOptions): void {
  const { look, pose } = o;
  const b = look.build;
  const s = o.scale ?? 1;
  const H = b.torsoH;
  const ground = lowestAnkle(b, [pose.nearLeg, pose.farLeg]) + 12;
  const lean = mat(0, 0, pose.lean);
  const nearHip: Vec = [-b.waist * 0.32, -2];
  const farHip: Vec = [b.waist * 0.34, -4];
  const nearShoulder: Vec = [-b.shoulder * 0.42, -H + 12];
  const farShoulder: Vec = [b.shoulder * 0.48, -H + 10];
  const headAt: Vec = [6, -H - b.neck - 42 * b.head];
  const near = armParts(look, nearShoulder, pose.near, lean);
  const far = armParts(look, farShoulder, pose.far, lean);
  const head = staffHeadParts(look, headAt, pose.headTilt, o.expression ?? pose.expression, o.blink ?? 0, pose.lookBack, pose.bounce);
  const headLean = head.face.map((p) => ({ ...p, m: mul(lean, p.m) }));
  const backLean = head.back.map((p) => ({ ...p, m: mul(lean, p.m) }));

  ctx.save();
  ctx.translate(o.x, o.y);
  if ((o.facing ?? 1) < 0) ctx.scale(-1, 1);
  ctx.scale(s, s);
  ctx.translate(0, -ground + Math.min(0, pose.lift));
  ctx.scale(pose.squash[0], pose.squash[1]);

  const baton = o.baton !== false && pose.hold !== null;
  const holder = pose.hold === "far" ? far : near;
  const drawHeld = (): void => {
    const [hx, hy] = holder.handAt;
    const [wx, wy] = [lean.a * hx + lean.c * hy, lean.b * hx + lean.d * hy];
    const grip = pose.batonGrip === "grip";
    drawBaton(ctx, { x: wx, y: wy, angle: pose.lean + pose.batonAngle, length: STAFF_BATON_LENGTH, pivot: grip ? "grip" : "sleeve", flip: grip, line: LINES.outer * 0.8 });
  };

  const farArm = baton && pose.hold === "far" ? far.sleeve : [...far.sleeve, ...far.hand];
  drawFigure(ctx, [...legParts(look, farHip, pose.farLeg), ...farArm, ...backLean], LINES);
  if (baton && pose.hold === "far") {
    drawHeld();
    drawFigure(ctx, far.hand, LINES);
  }
  drawFigure(
    ctx,
    [
      { path: torsoPath(b), m: lean, tone: toneRim(look.topRamp, 9, look.topRamp.light), detail: outfitDetail(look, pose.bounce), sheen: { x: 0, y: -H * 0.5, r: H * 0.75, alpha: 0.18 } },
      ...hoodPart(look, lean),
      ...lanyardParts(look, lean, pose.bounce * 2),
      ...legParts(look, nearHip, pose.nearLeg),
      { path: capsule(headAt[0] - 2, -H + 4, headAt[0], -H - b.neck - 4, 9), m: lean, tone: tone(look.skin, 3) },
      ...headLean,
    ],
    LINES,
  );
  if (baton && pose.hold === "near") {
    drawFigure(ctx, near.sleeve, LINES);
    drawHeld();
    drawFigure(ctx, near.hand, LINES);
  } else drawFigure(ctx, [...near.sleeve, ...near.hand], LINES);
  ctx.restore();

  if (pose.dropped && o.baton !== false) {
    drawBatonLying(ctx, { x: o.x + 70 * s * (o.facing ?? 1), y: o.y, length: STAFF_BATON_LENGTH * s * 0.92, facing: o.facing ?? 1 });
  }
}

export { hipHeight };
