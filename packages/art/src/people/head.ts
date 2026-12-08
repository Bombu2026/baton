// Staff heads: one face construction (3/4 view facing right) dressed by four hairstyles
// and their accessories. Head space: origin at the centre of the skull, about 100 units tall.

import { CORAL, FACE, GOLD, INK, CLOTH, type Ramp } from "../palette";
import { faceSpec, type CeoExpression, type FaceSpec } from "../ceo/face";
import { ellipse, memo, smoothClosed, tone, toneRim, type Ctx, type Part } from "../kit";
import { IDENTITY, mul, mat, type Mat, type Vec } from "../geom";
import type { EmployeeLook } from "./looks";

const headPath = memo(() => {
  const p = new Path2D();
  p.moveTo(-4, -50);
  p.bezierCurveTo(22, -52, 43, -37, 45, -13);
  p.quadraticCurveTo(46, -4, 53, 4);
  p.quadraticCurveTo(56, 10, 47, 11);
  p.quadraticCurveTo(45, 17, 44, 22);
  p.bezierCurveTo(42, 37, 26, 47, 8, 47);
  p.bezierCurveTo(-18, 48, -45, 32, -48, 4);
  p.bezierCurveTo(-51, -26, -32, -50, -4, -50);
  p.closePath();
  return p;
});

const earPath = memo(() => {
  const p = new Path2D();
  p.moveTo(-10, -6);
  p.bezierCurveTo(-18, -10, -26, -4, -24, 6);
  p.bezierCurveTo(-23, 15, -17, 19, -11, 16);
  p.closePath();
  return p;
});

interface Eye {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly inner: number;
}
const EYES: readonly Eye[] = [
  { x: 12, y: 0, rx: 7.6, ry: 10.8, inner: 1 },
  { x: 34, y: -1, rx: 6.2, ry: 9.8, inner: -1 },
];

function eyes(ctx: Ctx, spec: FaceSpec, blink: number, skin: Ramp, hair: Ramp): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const e of EYES) {
    if (spec.eyes === "happy") {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(e.x - e.rx, e.y + 2);
      ctx.quadraticCurveTo(e.x, e.y - e.ry, e.x + e.rx, e.y + 2);
      ctx.stroke();
      continue;
    }
    if (spec.eyes === "spiral") {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 4; a += 0.25) {
        const r = (a / (Math.PI * 4)) * e.rx;
        const x = e.x + Math.cos(a) * r;
        const y = e.y + Math.sin(a) * r * 1.3;
        if (a === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      continue;
    }
    const wide = spec.eyes === "wide";
    if (wide) {
      ctx.fillStyle = FACE.white;
      ctx.fill(ellipse(e.x, e.y, e.rx + 2.5, e.ry + 2));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.stroke(ellipse(e.x, e.y, e.rx + 2.5, e.ry + 2));
      ctx.fillStyle = FACE.eye;
      ctx.fill(ellipse(e.x + 1, e.y + 1, e.rx * 0.5, e.ry * 0.5));
    } else {
      ctx.fillStyle = FACE.white;
      ctx.fill(ellipse(e.x - 0.8, e.y, e.rx + 2.6, e.ry + 1.8));
      ctx.strokeStyle = skin.deep;
      ctx.lineWidth = 1.6;
      ctx.stroke(ellipse(e.x - 0.8, e.y, e.rx + 2.6, e.ry + 1.8));
      ctx.fillStyle = FACE.eye;
      ctx.fill(ellipse(e.x + 0.8, e.y + 0.5, e.rx * 0.86, e.ry * 0.9));
      ctx.fillStyle = FACE.white;
      ctx.fill(ellipse(e.x - e.rx * 0.18, e.y - e.ry * 0.32, e.rx * 0.36, e.ry * 0.26));
      ctx.fill(ellipse(e.x + e.rx * 0.4, e.y + e.ry * 0.36, e.rx * 0.14, e.ry * 0.11));
    }
    const closure = Math.max(wide || spec.lid < 0.25 ? 0 : spec.lid * 0.8, blink);
    if (closure > 0.02) {
      const top = e.y - e.ry - 1;
      const edge = top + (e.ry * 2 + 2) * closure;
      const slope = spec.lidTilt * e.inner * (1 - blink);
      ctx.save();
      ctx.clip(ellipse(e.x - 0.8, e.y, e.rx + 3, e.ry + 2.2));
      ctx.fillStyle = skin.shade;
      ctx.beginPath();
      ctx.moveTo(e.x - e.rx - 3, top - 6);
      ctx.lineTo(e.x + e.rx + 3, top - 6);
      ctx.lineTo(e.x + e.rx + 3, edge + slope * e.rx);
      ctx.lineTo(e.x - e.rx - 3, edge - slope * e.rx);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(e.x - e.rx - 3, edge - slope * e.rx);
      ctx.lineTo(e.x + e.rx + 2, edge + slope * e.rx);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = hair.deep;
  ctx.lineWidth = 3.4;
  EYES.forEach((e, i) => {
    const y = e.y - e.ry - 9 + spec.browY * 0.5;
    const w = i === 0 ? 8 : 6;
    const slope = spec.browTilt * e.inner * 5;
    ctx.beginPath();
    ctx.moveTo(e.x - w, y - slope + 1);
    ctx.quadraticCurveTo(e.x, y - 2.5, e.x + w, y + slope);
    ctx.stroke();
  });
}

function mouth(ctx: Ctx, spec: FaceSpec): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const open = (p: Path2D, tongue: boolean): void => {
    ctx.fillStyle = FACE.mouth;
    ctx.fill(p);
    if (tongue) {
      ctx.save();
      ctx.clip(p);
      ctx.fillStyle = FACE.tongue;
      ctx.fill(ellipse(33, 33, 9, 6));
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(20, 17, 26, 4);
      ctx.restore();
    }
    ctx.stroke(p);
  };
  switch (spec.mouth) {
    case "grin":
    case "shout": {
      const p = new Path2D();
      const d = spec.mouth === "shout" ? 18 : 13;
      p.moveTo(22, 19);
      p.quadraticCurveTo(34, 22, 45, 17);
      p.quadraticCurveTo(44, 19 + d, 33, 19 + d);
      p.quadraticCurveTo(23, 18 + d, 22, 19);
      p.closePath();
      open(p, true);
      break;
    }
    case "o":
      open(ellipse(36, 26, 4.5, 6), false);
      break;
    case "dizzy":
      ctx.beginPath();
      ctx.moveTo(22, 26);
      ctx.quadraticCurveTo(27, 21, 31, 26);
      ctx.quadraticCurveTo(36, 31, 41, 25);
      ctx.stroke();
      break;
    case "frown":
      ctx.beginPath();
      ctx.moveTo(24, 29);
      ctx.quadraticCurveTo(33, 21, 42, 27);
      ctx.stroke();
      break;
    case "flat":
      ctx.beginPath();
      ctx.moveTo(25, 25);
      ctx.lineTo(41, 24);
      ctx.stroke();
      break;
    default:
      ctx.beginPath();
      ctx.moveTo(23, 22);
      ctx.quadraticCurveTo(33, 30, 43, 21);
      ctx.stroke();
  }
}

function faceDetail(look: EmployeeLook, spec: FaceSpec, blink: number): (ctx: Ctx) => void {
  return (ctx) => {
    ctx.globalAlpha = 0.3 + spec.blush * 0.4;
    ctx.fillStyle = FACE.blush;
    ctx.fill(ellipse(10, 15, 10, 6));
    ctx.fill(ellipse(40, 14, 5, 5));
    ctx.globalAlpha = 1;
    if (look.accessories.includes("freckles")) {
      ctx.fillStyle = look.skin.deep;
      for (const [fx, fy] of [[4, 10], [9, 13], [15, 10], [37, 9], [41, 12], [12, 16]] as const) ctx.fill(ellipse(fx, fy, 1.4, 1.4));
    }
    ctx.strokeStyle = look.skin.deep;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(45, 4);
    ctx.quadraticCurveTo(41, 8, 44, 11);
    ctx.stroke();
    eyes(ctx, spec, blink, look.skin, look.hair);
    mouth(ctx, spec);
  };
}

/** Bumpy outline around a centre: curls and puffs. */
function cloud(cx: number, cy: number, rx: number, ry: number, bumps: number, depth: number, spin = 0): Path2D {
  const pts: Vec[] = [];
  for (let i = 0; i < bumps * 2; i++) {
    const a = (i / (bumps * 2)) * Math.PI * 2 + spin;
    const k = i % 2 === 0 ? 1 : 1 - depth;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return smoothClosed(pts);
}

interface HairParts {
  readonly back: Part[];
  readonly front: Part[];
}

function hairParts(look: EmployeeLook, head: Mat, bounce: number): HairParts {
  const h = look.hair;
  const t = tone(h, 7);
  switch (look.hairStyle) {
    case "curls": {
      const back = cloud(-8, -24, 64, 56, 8, 0.14, 0.2);
      const front = smoothClosed([
        [-54, 8], [-62, -14], [-58, -40], [-40, -62], [-12, -74], [16, -70], [38, -58], [52, -40], [50, -22],
        [40, -24], [34, -14], [24, -24], [14, -16], [4, -26], [-8, -18], [-18, -26], [-28, -12], [-38, -6], [-44, 8],
      ]);
      const curl = (ctx: Ctx): void => {
        ctx.strokeStyle = h.deep;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        for (const [x, y, r] of [[-34, -44, 8], [-8, -56, 8], [18, -50, 7], [-46, -20, 7], [38, -42, 6], [-22, -30, 6]] as const) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0.4, Math.PI * 1.5);
          ctx.stroke();
        }
      };
      return {
        back: [{ path: back, m: mul(head, mat(0, bounce * 1.5)), tone: t }],
        front: [{ path: front, m: mul(head, mat(0, bounce * 1.2)), tone: tone(h, 6), detail: curl }],
      };
    }
    case "spikes": {
      const front = new Path2D();
      front.moveTo(-50, 6);
      front.bezierCurveTo(-56, -24, -40, -52, -18, -58);
      front.lineTo(-22, -72);
      front.lineTo(-2, -60);
      front.lineTo(4, -78);
      front.lineTo(18, -60);
      front.lineTo(34, -72);
      front.lineTo(36, -52);
      front.lineTo(54, -54);
      front.lineTo(46, -34);
      front.quadraticCurveTo(38, -38, 26, -34);
      front.lineTo(18, -40);
      front.lineTo(10, -32);
      front.quadraticCurveTo(-12, -38, -26, -22);
      front.quadraticCurveTo(-34, -6, -36, 6);
      front.closePath();
      const shave = (ctx: Ctx): void => {
        ctx.strokeStyle = h.light;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-28, -48);
        ctx.quadraticCurveTo(-8, -56, 8, -58);
        ctx.moveTo(-36, -34);
        ctx.quadraticCurveTo(-24, -44, -8, -46);
        ctx.stroke();
      };
      return { back: [], front: [{ path: front, m: head, tone: t, detail: shave }] };
    }
    case "puff": {
      const puff = cloud(-14, -66, 44, 38, 12, 0.06, 0.1);
      const cap = new Path2D();
      cap.moveTo(-49, 8);
      cap.bezierCurveTo(-54, -30, -30, -54, 0, -54);
      cap.bezierCurveTo(24, -54, 42, -42, 46, -24);
      cap.quadraticCurveTo(30, -32, 14, -32);
      cap.quadraticCurveTo(-16, -30, -30, -12);
      cap.quadraticCurveTo(-38, -2, -38, 8);
      cap.closePath();
      const band = new Path2D();
      band.moveTo(-40, -44);
      band.quadraticCurveTo(-14, -60, 14, -52);
      band.lineTo(12, -42);
      band.quadraticCurveTo(-12, -48, -34, -34);
      band.closePath();
      const texture = (ctx: Ctx): void => {
        ctx.fillStyle = h.light;
        for (const [x, y] of [[-34, -82], [-20, -92], [-2, -86], [-40, -66], [8, -74], [-24, -72]] as const) ctx.fill(ellipse(x, y, 2.2, 2.2));
      };
      return {
        back: [{ path: puff, m: mul(head, mat(0, bounce * 2)), tone: toneRim(h, 9, h.light), detail: texture }],
        front: [
          { path: cap, m: head, tone: tone(h, 5) },
          { path: band, m: head, tone: tone(CORAL, 4), line: "inner" },
        ],
      };
    }
    case "fringe": {
      const fringe = smoothClosed([
        [-36, -26], [-48, -22], [-54, -8], [-56, 6], [-50, 18], [-42, 26], [-34, 22], [-36, 12], [-30, 4], [-32, -8], [-26, -18],
      ]);
      const strands = (ctx: Ctx): void => {
        ctx.strokeStyle = h.deep;
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-46, -12);
        ctx.quadraticCurveTo(-50, 2, -44, 14);
        ctx.moveTo(-38, -16);
        ctx.quadraticCurveTo(-42, -2, -38, 8);
        ctx.stroke();
      };
      return { back: [], front: [{ path: fringe, m: head, tone: tone(h, 5), detail: strands }] };
    }
  }
}

/** Accessories drawn over the head: glasses, visor, moustache, earrings, headset. */
function accessoryParts(look: EmployeeLook, head: Mat): Part[] {
  const out: Part[] = [];
  const has = (a: string): boolean => look.accessories.some((x) => x === a);
  if (has("mustache")) {
    const m = smoothClosed([[24, 14], [34, 10], [46, 11], [54, 18], [50, 24], [42, 20], [34, 22], [26, 26], [20, 22]]);
    out.push({ path: m, m: head, tone: tone(look.hair, 4) });
  }
  if (has("earrings")) {
    const ring = new Path2D();
    ring.ellipse(-15, 25, 6, 7.5, 0, 0, Math.PI * 2);
    ring.ellipse(-15, 25, 3.2, 4.6, 0, 0, Math.PI * 2, true);
    out.push({ path: ring, m: head, tone: tone(GOLD, 2), line: "inner", lineWidth: 2.6 });
  }
  if (has("glasses")) {
    const frame = new Path2D();
    frame.addPath(ellipse(11, -1, 11.5, 11));
    frame.addPath(ellipse(34, -2, 8.5, 10.5));
    out.push({
      path: frame,
      m: head,
      fill: "rgba(210,240,255,0.22)",
      line: "inner",
      lineWidth: 3.6,
      detail: (ctx) => {
        ctx.strokeStyle = "rgba(255,255,255,0.8)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(4, -7);
        ctx.lineTo(8, -10);
        ctx.stroke();
      },
    });
    const arm = new Path2D();
    arm.moveTo(-0.5, -3);
    arm.lineTo(-14, -4);
    arm.moveTo(22.5, -2);
    arm.lineTo(25.5, -3);
    out.push({ path: arm, m: head, line: "inner", lineWidth: 3.6 });
  }
  if (has("headset")) {
    const band = new Path2D();
    band.moveTo(-30, 8);
    band.quadraticCurveTo(-34, -40, -10, -52);
    out.push({ path: band, m: head, line: "inner", lineWidth: 5 });
    out.push({ path: ellipse(-18, 6, 8, 10), m: head, tone: tone(CLOTH.charcoal, 3) });
    const boom = new Path2D();
    boom.moveTo(-14, 14);
    boom.quadraticCurveTo(0, 34, 22, 32);
    out.push({ path: boom, m: head, line: "inner", lineWidth: 3.4 });
    out.push({ path: ellipse(24, 32, 4, 3.4), m: head, tone: tone(CLOTH.charcoal, 2) });
  }
  if (has("visor")) {
    const band = new Path2D();
    band.moveTo(-46, -20);
    band.quadraticCurveTo(-4, -46, 44, -32);
    band.lineTo(45, -24);
    band.quadraticCurveTo(-4, -38, -46, -12);
    band.closePath();
    out.push({ path: band, m: head, tone: tone(CLOTH.visor, 3) });
    const brim = new Path2D();
    brim.moveTo(14, -36);
    brim.quadraticCurveTo(52, -42, 76, -26);
    brim.quadraticCurveTo(62, -16, 40, -20);
    brim.quadraticCurveTo(26, -24, 14, -28);
    brim.closePath();
    out.push({
      path: brim,
      m: head,
      fill: "rgba(95,208,142,0.72)",
      detail: (ctx) => {
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.fill(ellipse(46, -32, 18, 3, -0.15));
      },
    });
  }
  return out;
}

export interface StaffHead {
  readonly back: Part[];
  readonly face: Part[];
}

/** Head parts for a look. `lookBack` mirrors the head to look behind. */
export function staffHeadParts(look: EmployeeLook, at: Vec, tilt: number, expression: CeoExpression, blink: number, lookBack: boolean, bounce: number): StaffHead {
  const s = look.build.head;
  const head = mul(mat(at[0], at[1], tilt), lookBack ? { ...IDENTITY, a: -s, d: s } : { ...IDENTITY, a: s, d: s });
  const spec = faceSpec(expression);
  const hair = hairParts(look, head, bounce);
  const skin = toneRim(look.skin, 9, look.skin.light);
  const bald = look.hairStyle === "fringe";
  return {
    back: hair.back,
    face: [
      {
        path: headPath(),
        m: head,
        tone: skin,
        detail: (ctx) => {
          faceDetail(look, spec, blink)(ctx);
          if (bald) {
            ctx.fillStyle = "rgba(255,255,255,0.35)";
            ctx.fill(ellipse(-12, -38, 16, 6, -0.3));
          }
        },
        sheen: { x: -6, y: -4, r: 56, alpha: 0.14 },
      },
      {
        path: earPath(),
        m: head,
        tone: { ramp: look.skin, shade: [2, 2] },
        line: "inner",
        lineWidth: 3.2,
        detail: (ctx) => {
          ctx.strokeStyle = look.skin.deep;
          ctx.lineWidth = 2.6;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(-13, -1);
          ctx.quadraticCurveTo(-21, 0, -19, 8);
          ctx.quadraticCurveTo(-17, 12, -14, 10);
          ctx.stroke();
        },
      },
      ...hair.front,
      ...accessoryParts(look, head),
    ],
  };
}

