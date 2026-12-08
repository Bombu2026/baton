// The CEO, Baton Corporation's shiba: built from a pose, an expression and a few
// motion inputs, drawn back to front with one ink silhouette per layer.

import { BRAND, FACE, FUR, FUR_CREAM, GOLD, INK, SHIRT, SHOE, SOCK, SUIT, TIE } from "../palette";
import { IDENTITY, joints, mat, mul, trailAngle, type Limb, type Mat, type Vec } from "../geom";
import { capsule, drawFigure, ellipse, tone, toneRim, type Ctx, type Part } from "../kit";
import { drawBaton, drawBatonHandle, drawBatonRotor, drawBatonSpin } from "../baton";
import {
  drawBlush,
  drawClosedMouth,
  drawEyes,
  drawMark,
  faceSpec,
  openMouthDetail,
  openMouthPath,
  type CeoExpression,
  type FaceSpec,
} from "./face";
import { earPath, headPath, innerEarPath, knotPath, lapelFarPath, lapelNearPath, maskPath, muzzlePath, nosePath, shirtPath, shoePath, tailPath, torsoPath } from "./shapes";
import type { CeoBaton, CeoPose, PawShape } from "./poses";

const LINES = { outer: 12, inner: 5 } as const;
export const CEO_HEAD_SCALE = 0.84;

export interface CeoDrawOptions {
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
  readonly pose: CeoPose;
  /** Overrides the pose's suggested expression. */
  readonly expression?: CeoExpression;
  /** Eyelid closure 0..1 (see blinkAt). */
  readonly blink?: number;
  /** 1 faces right, -1 faces left. */
  readonly facing?: 1 | -1;
  /** Velocity in figure units per second: the tie, tail and ears trail behind it. */
  readonly velocity?: Vec;
  /** Extra squash and stretch on top of the pose: 1 is neutral, above 1 stretches. */
  readonly stretch?: number;
}

interface ArmParts {
  readonly sleeve: Part[];
  readonly paw: Part[];
}

const allOf = (a: ArmParts): Part[] => [...a.sleeve, ...a.paw];

function armParts(limb: Limb, paw: PawShape, watch: boolean): ArmParts {
  const j = joints(limb);
  const cuffLen = 9;
  const ca = Math.cos(limb.a2);
  const sa = Math.sin(limb.a2);
  const cx = j.wx + ca * cuffLen;
  const cy = j.wy + sa * cuffLen;
  const px = cx + ca * 11;
  const py = cy + sa * 11;
  const sleeve: Part[] = [
    { path: capsule(j.x0, j.y0, j.ex, j.ey, 16, 15), m: IDENTITY, tone: tone(SUIT, 7) },
    {
      path: capsule(j.ex, j.ey, j.wx, j.wy, 15, 13),
      m: IDENTITY,
      tone: tone(SUIT, 7),
      detail: (ctx) => {
        ctx.strokeStyle = SUIT.deep;
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        const mx = (j.ex + j.wx) / 2;
        const my = (j.ey + j.wy) / 2;
        ctx.beginPath();
        ctx.moveTo(mx + sa * 8, my - ca * 8);
        ctx.quadraticCurveTo(mx + ca * 6, my + sa * 6, mx - sa * 8, my + ca * 8);
        ctx.stroke();
      },
    },
    { path: capsule(j.wx, j.wy, cx, cy, 13.5), m: IDENTITY, tone: tone(SHIRT, 4) },
  ];
  const parts: Part[] = [];
  if (watch) sleeve.push({ path: capsule(j.wx - ca * 3, j.wy - sa * 3, j.wx + ca * 3, j.wy + sa * 3, 15), m: IDENTITY, tone: tone(GOLD, 3), line: "inner" });
  if (paw === "point") {
    parts.push({ path: capsule(px, py, px + ca * 22, py + sa * 22, 6.5, 5.5), m: IDENTITY, tone: tone(FUR_CREAM, 3) });
  }
  const r = paw === "open" ? 17 : paw === "point" ? 14 : 16;
  parts.push({
    path: ellipse(px, py, r, r - 1, limb.a2),
    m: IDENTITY,
    tone: tone(FUR_CREAM, 6),
    detail:
      paw === "grip" || paw === "point"
        ? (ctx) => {
            ctx.strokeStyle = INK;
            ctx.lineWidth = 3.2;
            ctx.lineCap = "round";
            for (const k of paw === "point" ? [-2] : [-5, 3]) {
              const bx = px - ca * (k + 2);
              const by = py - sa * (k + 2);
              ctx.beginPath();
              ctx.moveTo(bx - sa * 9, by + ca * 9);
              ctx.quadraticCurveTo(bx + ca * 6, by + sa * 6, bx + sa * 9, by - ca * 9);
              ctx.stroke();
            }
          }
        : paw === "open"
          ? (ctx) => {
              ctx.strokeStyle = INK;
              ctx.lineWidth = 3;
              ctx.lineCap = "round";
              for (const k of [-0.5, 0.5]) {
                const ax = px + Math.cos(limb.a2 + k) * 17;
                const ay = py + Math.sin(limb.a2 + k) * 17;
                ctx.beginPath();
                ctx.moveTo(ax, ay);
                ctx.lineTo(px + Math.cos(limb.a2 + k) * 9, py + Math.sin(limb.a2 + k) * 9);
                ctx.stroke();
              }
            }
          : undefined,
  });
  return { sleeve, paw: parts };
}

function legParts(hip: Vec, dir: number): Part[] {
  const m = mat(hip[0], hip[1], dir - Math.PI / 2);
  return [
    { path: capsule(0, -4, 0, 22, 15, 14), m, tone: tone(SUIT, 7) },
    { path: capsule(0, 22, 0, 30, 12), m, tone: tone(SOCK, 4) },
    {
      path: shoePath(),
      m,
      tone: tone(SHOE, 6),
      detail: (ctx) => {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fill(ellipse(16, 38, 7, 3.2, -0.2));
      },
    },
  ];
}

function faceDetail(spec: FaceSpec, blink: number): (ctx: Ctx) => void {
  return (ctx) => {
    ctx.fillStyle = FUR_CREAM.base;
    ctx.fill(maskPath());
    ctx.save();
    ctx.clip(maskPath());
    ctx.fillStyle = FUR_CREAM.shade;
    ctx.fill(ellipse(20, 68, 72, 22));
    ctx.restore();
    ctx.fillStyle = FUR.light;
    ctx.globalAlpha = 0.9;
    ctx.fill(ellipse(-26, -40, 24, 10, -0.3));
    ctx.globalAlpha = 1;
    drawBlush(ctx, spec);
    drawEyes(ctx, spec, blink);
  };
}

function torsoDetail(ctx: Ctx): void {
  ctx.strokeStyle = INK;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = SHIRT.base;
  ctx.fill(shirtPath());
  ctx.fillStyle = SUIT.light;
  ctx.fill(lapelNearPath());
  ctx.lineWidth = 3.5;
  ctx.stroke(lapelNearPath());
  ctx.fillStyle = SUIT.shade;
  ctx.fill(lapelFarPath());
  ctx.stroke(lapelFarPath());
  ctx.beginPath();
  ctx.moveTo(10, -6);
  ctx.lineTo(12, 40);
  ctx.stroke();
  const notch = new Path2D();
  notch.moveTo(2, 52);
  notch.lineTo(12, 38);
  notch.lineTo(24, 52);
  notch.closePath();
  ctx.fillStyle = SUIT.deep;
  ctx.fill(notch);
  ctx.stroke(notch);
  for (const y of [10, 28]) {
    const b = ellipse(17, y, 5, 5);
    ctx.fillStyle = GOLD.base;
    ctx.fill(b);
    ctx.lineWidth = 2.8;
    ctx.stroke(b);
  }
  const sq = new Path2D();
  sq.moveTo(26, -16);
  sq.lineTo(31, -27);
  sq.lineTo(35, -20);
  sq.lineTo(40, -28);
  sq.lineTo(44, -16);
  sq.closePath();
  ctx.fillStyle = BRAND.mint;
  ctx.fill(sq);
  ctx.lineWidth = 3;
  ctx.stroke(sq);
  ctx.beginPath();
  ctx.moveTo(23, -15);
  ctx.lineTo(47, -15);
  ctx.lineWidth = 3.5;
  ctx.stroke();
  const pin = ellipse(-13, -24, 6.5, 6.5);
  ctx.fillStyle = GOLD.base;
  ctx.fill(pin);
  ctx.lineWidth = 2.6;
  ctx.stroke(pin);
  ctx.fillStyle = BRAND.cream;
  ctx.fillRect(-17, -26, 6, 3);
  ctx.fillStyle = BRAND.mint;
  ctx.fillRect(-11, -26, 4, 3);
  ctx.fillRect(-10, -29, 2, 3);
  ctx.fillStyle = SUIT.deep;
  ctx.globalAlpha = 0.85;
  ctx.fill(ellipse(8, -50, 58, 16));
  ctx.globalAlpha = 1;
}

function tailPart(angle: number): Part {
  return {
    path: tailPath(),
    m: mat(-44, 16, -0.15 + angle),
    tone: tone(FUR, 7),
    detail: (ctx) => {
      ctx.fillStyle = FUR_CREAM.base;
      ctx.fill(ellipse(-20, 4, 22, 11, -0.35));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-14, -26);
      ctx.quadraticCurveTo(-28, -26, -30, -12);
      ctx.stroke();
    },
  };
}

/** Tie as a fluttering ribbon from the knot. */
function tiePath(angle: number, wave: number, len: number): { path: Path2D; left: Vec[]; right: Vec[] } {
  const dir: Vec = [Math.cos(angle), Math.sin(angle)];
  const nrm: Vec = [-dir[1], dir[0]];
  const left: Vec[] = [];
  const right: Vec[] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * 0.86;
    const off = Math.sin(wave + s * 5) * 9 * s;
    const cx = dir[0] * s * len + nrm[0] * off;
    const cy = dir[1] * s * len + nrm[1] * off;
    const hw = 5 + 8 * s;
    left.push([cx + nrm[0] * hw, cy + nrm[1] * hw]);
    right.push([cx - nrm[0] * hw, cy - nrm[1] * hw]);
  }
  const offTip = Math.sin(wave + 5) * 9;
  const p = new Path2D();
  left.forEach(([x, y], i) => (i === 0 ? p.moveTo(x, y) : p.lineTo(x, y)));
  p.lineTo(dir[0] * len + nrm[0] * offTip, dir[1] * len + nrm[1] * offTip);
  for (let i = right.length - 1; i >= 0; i--) {
    const pt = right[i];
    if (pt) p.lineTo(pt[0], pt[1]);
  }
  p.closePath();
  return { path: p, left, right };
}

function tieParts(angle: number, wave: number): Part[] {
  const tie = tiePath(angle, wave, 66);
  return [
    {
      path: tie.path,
      m: mat(9, -36),
      tone: tone(TIE, 5),
      detail: (ctx) => {
        ctx.strokeStyle = BRAND.mint;
        ctx.lineWidth = 4.5;
        for (const i of [2, 4, 6]) {
          const a = tie.left[i];
          const b = tie.right[i - 1];
          if (!a || !b) continue;
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.stroke();
        }
      },
    },
    { path: knotPath(), m: mat(9, -38), tone: tone(TIE, 3) },
  ];
}

function headParts(head: Mat, ears: number, spec: FaceSpec, blink: number): Part[] {
  const innerEar = (ctx: Ctx): void => {
    ctx.fillStyle = FACE.innerEar;
    ctx.fill(innerEarPath());
    ctx.strokeStyle = "rgba(220,150,110,0.5)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-5, -8);
    ctx.lineTo(-1, -24);
    ctx.moveTo(5, -6);
    ctx.lineTo(6, -20);
    ctx.stroke();
  };
  const mouth = openMouthPath(spec.mouth);
  const parts: Part[] = [
    { path: earPath(), m: mul(head, mat(26, -50, 0.08 + ears * 0.6, 0.82, 1)), tone: tone(FUR, 7), detail: innerEar },
    { path: earPath(), m: mul(head, mat(-36, -44, -0.34 + ears)), tone: tone(FUR, 8), detail: innerEar },
    { path: headPath(), m: head, tone: toneRim(FUR, 15, "#ffc08a"), detail: faceDetail(spec, blink), sheen: { x: -4, y: 0, r: 74, alpha: 0.16 } },
    {
      path: muzzlePath(),
      m: head,
      tone: tone(FUR_CREAM, 8),
      line: "inner",
      lineWidth: 4,
      detail: mouth ? undefined : (ctx) => drawClosedMouth(ctx, spec.mouth),
    },
  ];
  if (mouth) parts.push({ path: mouth, m: head, fill: FACE.mouth, detail: openMouthDetail(spec.mouth), line: "inner", lineWidth: 4.5 });
  parts.push({
    path: nosePath(),
    m: head,
    fill: FACE.nose,
    line: "inner",
    lineWidth: 3,
    detail: (ctx) => {
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fill(ellipse(88, -10, 5, 2.8, -0.3));
    },
  });
  return parts;
}

function drawHeldBaton(ctx: Ctx, b: CeoBaton): void {
  const line = LINES.outer * 0.85;
  const placed = { x: b.x, y: b.y, angle: b.angle, length: b.length, pivot: b.pivot, flip: b.flip, line };
  if (b.view === "spin") drawBatonSpin(ctx, { ...placed, spin: b.spin });
  else if (b.view === "static") drawBaton(ctx, placed);
}

/** Draws the CEO. The whole figure is ink-outlined, cel-shaded and posed in one call. */
export function drawCeo(ctx: Ctx, o: CeoDrawOptions): void {
  const pose = o.pose;
  const spec = faceSpec(o.expression ?? pose.expression);
  const blink = o.blink ?? 0;
  const [vx, vy] = o.velocity ?? [0, 0];
  const k = o.stretch ?? 1;
  const sy = pose.squash[1] * k;
  const sx = pose.squash[0] / Math.sqrt(k);
  const s = o.scale ?? 1;
  const tieAngle = trailAngle(pose.tieAngle, vx, vy, 0.004);
  const ears = pose.ears - Math.min(0.5, Math.max(-0.3, vx * 0.0006 - vy * 0.0008));
  const tail = pose.tail - Math.max(-0.4, Math.min(0.4, vx * 0.0008));
  const head = mat(pose.headAt[0], pose.headAt[1], pose.headTilt, CEO_HEAD_SCALE);
  const b = pose.baton;
  const rotor =
    b && b.view === "rotor"
      ? { x: b.x, y: b.y, length: b.length, spinAngle: b.angle, k: 0.26, blur: b.blur, line: LINES.outer * 0.85 }
      : null;

  ctx.save();
  ctx.translate(o.x, o.y);
  if ((o.facing ?? 1) < 0) ctx.scale(-1, 1);
  ctx.rotate(pose.tilt);
  ctx.scale(s * sx, s * sy);
  ctx.translate(0, pose.lift);

  if (rotor) drawBatonRotor(ctx, { ...rotor, layer: "back" });
  drawFigure(ctx, legParts([17, 38], pose.farLeg), LINES);
  if (rotor) drawBatonHandle(ctx, { x: rotor.x, y: rotor.y, angle: Math.PI, length: rotor.length, pivot: "hub", line: rotor.line });
  if (b?.layer === "behind") drawHeldBaton(ctx, b);
  const far = armParts(pose.farArm, pose.farPaw, pose.watch);
  const near = armParts(pose.nearArm, pose.nearPaw, false);
  drawFigure(
    ctx,
    [
      ...(pose.farLayer === "behind" ? allOf(far) : []),
      ...(pose.nearLayer === "behind" ? allOf(near) : []),
      tailPart(tail),
      ...legParts([-12, 40], pose.nearLeg),
      { path: torsoPath(), m: IDENTITY, tone: toneRim(SUIT, 12, "#5d86c4"), detail: torsoDetail, sheen: { x: 0, y: 0, r: 56, alpha: 0.2 } },
      ...tieParts(tieAngle, pose.tieWave),
    ],
    LINES,
  );
  const chest = b?.layer === "chest";
  if (chest) {
    const sleeves = [...(pose.farLayer === "front" ? far.sleeve : []), ...(pose.nearLayer === "front" ? near.sleeve : [])];
    if (sleeves.length > 0) drawFigure(ctx, sleeves, LINES);
    drawHeldBaton(ctx, b);
  }
  drawFigure(
    ctx,
    [
      ...(pose.farLayer === "front" ? (chest ? far.paw : allOf(far)) : []),
      ...(pose.nearLayer === "front" ? (chest ? near.paw : allOf(near)) : []),
      ...headParts(head, ears, spec, blink),
    ],
    LINES,
  );
  if (b?.layer === "over") drawHeldBaton(ctx, b);
  const top = [...(pose.farLayer === "top" ? allOf(far) : []), ...(pose.nearLayer === "top" ? allOf(near) : [])];
  if (top.length > 0) drawFigure(ctx, top, LINES);
  if (rotor) drawBatonRotor(ctx, { ...rotor, layer: "front" });
  ctx.save();
  ctx.transform(head.a, head.b, head.c, head.d, head.e, head.f);
  drawMark(ctx, spec);
  ctx.restore();
  ctx.restore();
}
