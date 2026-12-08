// The CEO's face: eyes with lids, shiba brow dots, mouth shapes, blush and marks.
// Everything here draws in head space (see shapes.ts).

import { CORAL, FACE, FUR, FUR_CREAM, INK } from "../palette";
import { clamp, type Vec } from "../geom";
import { ellipse, type Ctx } from "../kit";

export type CeoExpression = "neutral" | "focused" | "delighted" | "surprised" | "vexed" | "dizzy";
export type EyeKind = "open" | "happy" | "wide" | "spiral";
export type MouthKind = "smile" | "grin" | "shout" | "o" | "frown" | "flat" | "dizzy";

export interface FaceSpec {
  readonly eyes: EyeKind;
  /** Upper-lid closure, 0 open, 1 shut. */
  readonly lid: number;
  /** Lid slope: positive lowers the inner corner (cross), negative the outer one (sad). */
  readonly lidTilt: number;
  /** Brow dots: vertical offset (negative is up) and slope like the lids. */
  readonly browY: number;
  readonly browTilt: number;
  readonly mouth: MouthKind;
  readonly blush: number;
  readonly mark: "none" | "anger" | "sweat";
}

const SPECS: Readonly<Record<CeoExpression, FaceSpec>> = Object.freeze({
  neutral: { eyes: "open", lid: 0.17, lidTilt: 0.04, browY: 0, browTilt: 0, mouth: "smile", blush: 0.7, mark: "none" },
  focused: { eyes: "open", lid: 0.46, lidTilt: 0.3, browY: 5, browTilt: 0.4, mouth: "flat", blush: 0.4, mark: "none" },
  delighted: { eyes: "happy", lid: 0, lidTilt: 0, browY: -6, browTilt: -0.15, mouth: "grin", blush: 1, mark: "none" },
  surprised: { eyes: "wide", lid: 0, lidTilt: 0, browY: -11, browTilt: -0.1, mouth: "o", blush: 0.5, mark: "sweat" },
  vexed: { eyes: "open", lid: 0.5, lidTilt: 0.42, browY: 6, browTilt: 0.6, mouth: "frown", blush: 0.3, mark: "anger" },
  dizzy: { eyes: "spiral", lid: 0, lidTilt: 0, browY: -4, browTilt: -0.2, mouth: "dizzy", blush: 0.5, mark: "none" },
});

export function faceSpec(expression: CeoExpression): FaceSpec {
  return SPECS[expression];
}

interface Eye {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  /** +1 when the inner corner is on +x (near eye), -1 otherwise. */
  readonly inner: number;
}

const EYES: readonly Eye[] = [
  { x: -9, y: -8, rx: 14, ry: 18.5, inner: 1 },
  { x: 36, y: -10, rx: 10.5, ry: 16, inner: -1 },
];

const BROWS: readonly (Vec & readonly [number, number])[] = [
  [-14, -34],
  [34, -37],
];

function openEye(ctx: Ctx, e: Eye, wide: boolean): void {
  if (wide) {
    ctx.fillStyle = FACE.white;
    ctx.fill(ellipse(e.x, e.y, e.rx + 2, e.ry + 2));
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.stroke(ellipse(e.x, e.y, e.rx + 2, e.ry + 2));
    ctx.fillStyle = FACE.eye;
    ctx.fill(ellipse(e.x + 2, e.y + 1, e.rx * 0.45, e.ry * 0.45));
    ctx.fillStyle = FACE.white;
    ctx.fill(ellipse(e.x, e.y - 2, e.rx * 0.16, e.ry * 0.14));
    return;
  }
  ctx.fillStyle = FACE.eye;
  ctx.fill(ellipse(e.x, e.y, e.rx, e.ry));
  ctx.save();
  ctx.clip(ellipse(e.x, e.y, e.rx, e.ry));
  ctx.fillStyle = FACE.iris;
  ctx.fill(ellipse(e.x + 2, e.y + e.ry * 0.95, e.rx * 0.82, e.ry * 0.5));
  ctx.restore();
  ctx.fillStyle = FACE.white;
  ctx.fill(ellipse(e.x - e.rx * 0.28, e.y - e.ry * 0.3, e.rx * 0.4, e.ry * 0.32));
  ctx.fill(ellipse(e.x + e.rx * 0.36, e.y + e.ry * 0.32, e.rx * 0.15, e.ry * 0.12));
}

/** Fur lid lowered over the eye, with a thick ink lash line. */
function lid(ctx: Ctx, e: Eye, closure: number, tilt: number): void {
  if (closure <= 0.02) return;
  const k = clamp(closure, 0, 1);
  const top = e.y - e.ry - 2;
  const edge = top + (e.ry * 2 + 4) * k;
  const slope = tilt * e.inner;
  const y0 = edge - slope * e.rx;
  const y1 = edge + slope * e.rx;
  ctx.save();
  ctx.clip(ellipse(e.x, e.y, e.rx + 1.5, e.ry + 1.5));
  ctx.fillStyle = FUR.base;
  ctx.beginPath();
  ctx.moveTo(e.x - e.rx - 4, top - 10);
  ctx.lineTo(e.x + e.rx + 4, top - 10);
  ctx.lineTo(e.x + e.rx + 4, y1);
  ctx.lineTo(e.x - e.rx - 4, y0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  const sag = k > 0.92 ? 4 : 0;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4 + k * 1.5;
  ctx.lineCap = "round";
  const half = Math.sqrt(Math.max(0, 1 - ((edge - e.y) / (e.ry + 1.5)) ** 2)) * (e.rx + 1.5);
  ctx.beginPath();
  ctx.moveTo(e.x - half - 1, y0 + (y1 - y0) * ((e.rx - half) / (2 * e.rx)) - 0.5);
  ctx.quadraticCurveTo(e.x, (y0 + y1) / 2 + sag, e.x + half + 1, y0 + (y1 - y0) * ((e.rx + half) / (2 * e.rx)) - 0.5);
  ctx.stroke();
}

function happyEye(ctx: Ctx, e: Eye): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(e.x - e.rx, e.y + 4);
  ctx.quadraticCurveTo(e.x, e.y - e.ry * 1.1, e.x + e.rx, e.y + 4);
  ctx.stroke();
}

function spiralEye(ctx: Ctx, e: Eye): void {
  ctx.fillStyle = FACE.white;
  ctx.fill(ellipse(e.x, e.y, e.rx + 3, e.ry + 2));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.stroke(ellipse(e.x, e.y, e.rx + 3, e.ry + 2));
  ctx.beginPath();
  const turns = Math.PI * 5;
  for (let a = 0; a < turns; a += 0.2) {
    const r = (a / turns) * e.rx;
    const x = e.x + Math.cos(a) * r;
    const y = e.y + Math.sin(a) * r * (e.ry / e.rx);
    if (a === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** Eyes, lids and brow dots. `blink` closes the lids further. */
export function drawEyes(ctx: Ctx, spec: FaceSpec, blink: number): void {
  ctx.lineJoin = "round";
  for (const e of EYES) {
    if (spec.eyes === "happy") happyEye(ctx, e);
    else if (spec.eyes === "spiral") spiralEye(ctx, e);
    else {
      openEye(ctx, e, spec.eyes === "wide");
      lid(ctx, e, Math.max(spec.lid, blink), spec.lidTilt * (1 - blink));
    }
  }
  ctx.fillStyle = FUR_CREAM.base;
  BROWS.forEach(([bx, by], i) => {
    const inner = EYES[i]?.inner ?? 1;
    const rx = i === 0 ? 10 : 7.5;
    const ry = i === 0 ? 6.5 : 5;
    ctx.fill(ellipse(bx, by + spec.browY, rx, ry, -0.25 + spec.browTilt * inner));
  });
}

export function drawBlush(ctx: Ctx, spec: FaceSpec): void {
  if (spec.blush <= 0) return;
  ctx.globalAlpha = spec.blush;
  ctx.fillStyle = FACE.blush;
  ctx.fill(ellipse(-30, 22, 15, 8, -0.1));
  ctx.globalAlpha = 1;
}

/** Open mouths are their own part under the muzzle. */
export function openMouthPath(kind: MouthKind): Path2D | null {
  const p = new Path2D();
  switch (kind) {
    case "shout":
      p.moveTo(48, 20);
      p.bezierCurveTo(60, 26, 80, 26, 92, 18);
      p.bezierCurveTo(94, 40, 82, 58, 68, 58);
      p.bezierCurveTo(54, 58, 46, 40, 48, 20);
      break;
    case "dizzy":
      p.moveTo(50, 24);
      p.bezierCurveTo(60, 30, 78, 28, 90, 22);
      p.bezierCurveTo(88, 34, 78, 42, 66, 42);
      p.bezierCurveTo(56, 42, 50, 34, 50, 24);
      break;
    case "grin":
      p.moveTo(50, 22);
      p.bezierCurveTo(62, 29, 80, 28, 92, 19);
      p.bezierCurveTo(92, 36, 80, 50, 66, 50);
      p.bezierCurveTo(54, 50, 48, 36, 50, 22);
      break;
    case "o":
      p.ellipse(80, 30, 8, 10, 0, 0, Math.PI * 2);
      break;
    default:
      return null;
  }
  p.closePath();
  return p;
}

export function openMouthDetail(kind: MouthKind): (ctx: Ctx) => void {
  return (ctx) => {
    ctx.fillStyle = FACE.tongue;
    if (kind === "dizzy") {
      ctx.fill(ellipse(76, 44, 11, 16, -0.5));
      return;
    }
    if (kind === "o") {
      ctx.fill(ellipse(80, 38, 7, 5));
      return;
    }
    ctx.fill(ellipse(68, kind === "shout" ? 56 : 49, 17, 12));
    ctx.fillStyle = FACE.tongueShade;
    ctx.fillRect(67, 38, 2.5, 20);
  };
}

/** Closed mouths are ink lines on the muzzle: the calm shiba smile, a frown, a set jaw. */
export function drawClosedMouth(ctx: Ctx, kind: MouthKind): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(90, 6);
  ctx.lineTo(89, 14);
  if (kind === "smile") {
    ctx.moveTo(62, 14);
    ctx.quadraticCurveTo(66, 24, 78, 22);
    ctx.quadraticCurveTo(86, 21, 89, 14);
    ctx.quadraticCurveTo(93, 20, 99, 16);
  } else if (kind === "frown") {
    ctx.moveTo(64, 26);
    ctx.quadraticCurveTo(74, 16, 89, 18);
    ctx.quadraticCurveTo(95, 19, 98, 24);
  } else {
    ctx.moveTo(66, 20);
    ctx.quadraticCurveTo(78, 19, 89, 16);
    ctx.lineTo(97, 18);
  }
  ctx.stroke();
}

/** Cartoon marks over the head: a red cross for anger, a sweat drop for shock. */
export function drawMark(ctx: Ctx, spec: FaceSpec): void {
  if (spec.mark === "anger") {
    ctx.save();
    ctx.translate(46, -58);
    ctx.strokeStyle = INK;
    ctx.lineCap = "round";
    for (const [w, color] of [[10, INK], [5, CORAL.base]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const c = Math.cos(a + 0.785);
        const s = Math.sin(a + 0.785);
        ctx.moveTo(c * 5 - s * 5, s * 5 + c * 5);
        ctx.quadraticCurveTo(c * 9, s * 9, c * 15 + s * 3, s * 15 - c * 3);
      }
      ctx.stroke();
    }
    ctx.restore();
  } else if (spec.mark === "sweat") {
    const p = new Path2D();
    p.moveTo(-58, -46);
    p.quadraticCurveTo(-48, -30, -52, -24);
    p.quadraticCurveTo(-58, -18, -64, -24);
    p.quadraticCurveTo(-68, -30, -58, -46);
    p.closePath();
    ctx.fillStyle = "#bfe9ff";
    ctx.fill(p);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.stroke(p);
    ctx.fillStyle = FACE.white;
    ctx.fill(ellipse(-60, -28, 2.4, 3.5));
  }
}
