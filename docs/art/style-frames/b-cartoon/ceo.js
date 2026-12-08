// The CEO: a shiba inu in a suit, facing right, drawn from a pose.
// Figure space: origin at the torso centre, about 300 units from rotor to shoes.

import { INK, FUR, FUR_CREAM, SUIT, SHIRT, TIE, SHOE, SOCK, GOLD, FACE, BRAND } from "./palette.js";
import { drawFigure, mat, capsule, ellipse, smoothClosed, sparkle } from "./draw-kit.js";
import { drawRotor, drawTonfa, gripPaths } from "./baton.js";

const LINES = { outer: 12, inner: 5 };
const HEAD_SCALE = 0.84;

/** @param {object} ramp @param {number} k shadow thickness in local units */
const tone = (ramp, k) => ({ ramp, shade: [k * 0.8, k], deep: [k * 0.3, k * 0.38], light: [k * 0.42, k * 0.5] });
/** Same, plus a mint bounce light from the partitions on the shadow edge. */
const toneRim = (ramp, k, color) => ({ ...tone(ramp, k), rim: { color, off: [k * 0.16, k * 0.2] } });

/**
 * @typedef {Object} Limb
 * @property {[number, number]} from
 * @property {number} a1  upper segment direction (rad, 0 = right, +PI/2 = down)
 * @property {number} a2  lower segment direction
 * @property {number} l1 @property {number} l2
 */

/**
 * @typedef {Object} Pose
 * @property {number} tilt @property {[number, number]} squash  x and y scale (squash and stretch) @property {number} headTilt
 * @property {[number, number]} headAt
 * @property {Limb} nearArm @property {Limb} farArm
 * @property {"back" | "front" | "top"} nearArmLayer  behind the head, over the torso, or over the head
 * @property {number} nearLeg @property {number} farLeg  leg directions
 * @property {number} earBlow @property {number} tieAngle @property {number} tieWave
 * @property {"open" | "squint" | "spiral"} eyes
 * @property {"grin" | "shout" | "dizzy"} mouth
 * @property {null | { x: number, y: number, blur: number, angle: number }} rotor  spinning tonfa held above the head
 * @property {null | { x: number, y: number, angle: number }} loose  tonfa knocked out of the paws
 */

/** Two-bone reach: shoulder to target, elbow bent to the `side` (+1 or -1). */
export function reach(from, to, l1, l2, side) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const d = Math.min(Math.max(Math.hypot(dx, dy), 1), l1 + l2 - 0.01);
  const a = Math.atan2(dy, dx);
  const bend = Math.acos(Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const a1 = a + side * bend;
  const ex = from[0] + Math.cos(a1) * l1;
  const ey = from[1] + Math.sin(a1) * l1;
  return { from, a1, a2: Math.atan2(to[1] - ey, to[0] - ex), l1, l2 };
}

const ROTOR_GRIP = 64;

/** @type {Record<"fly" | "boost" | "crash", (t: number) => Pose>} */
export const POSES = {
  fly: (t) => ({
    tilt: 0.1,
    squash: [1, 1],
    headTilt: -0.05,
    headAt: [10, -100],
    farArm: { from: [26, -34], a1: 0.3, a2: -0.12, l1: 36, l2: 36 },
    nearArm: reach([-30, -30], [-38, -160], 78, 78, -1),
    nearArmLayer: "back",
    nearLeg: 2.15 + Math.sin(t * 9) * 0.12,
    farLeg: 2.45 + Math.sin(t * 9 + 1.6) * 0.12,
    earBlow: -0.28,
    tieAngle: Math.PI - 0.42,
    tieWave: t * 14,
    eyes: "open",
    mouth: "grin",
    rotor: { x: -34, y: -222, blur: 1, angle: 0.22 + t * 40 },
    loose: null,
  }),
  boost: (t) => ({
    tilt: -0.04,
    squash: [0.9, 1.14],
    headTilt: -0.12,
    headAt: [8, -102],
    farArm: reach([26, -34], [-14, -172], 100, 100, -1),
    nearArm: reach([-30, -30], [-42, -160], 78, 78, -1),
    nearArmLayer: "back",
    nearLeg: 0.8,
    farLeg: 1.1,
    earBlow: -0.45,
    tieAngle: Math.PI / 2 + 0.5,
    tieWave: t * 18,
    eyes: "squint",
    mouth: "shout",
    rotor: { x: -28, y: -228, blur: 1, angle: 2.6 + t * 50 },
    loose: null,
  }),
  crash: () => ({
    tilt: -0.24,
    squash: [0.84, 1.1],
    headTilt: -0.22,
    headAt: [14, -98],
    farArm: { from: [26, -34], a1: -2.1, a2: -2.6, l1: 38, l2: 38 },
    nearArm: { from: [-28, -30], a1: Math.PI - 0.35, a2: Math.PI + 0.55, l1: 38, l2: 38 },
    nearArmLayer: "front",
    nearLeg: 2.45,
    farLeg: 2.8,
    earBlow: 0.45,
    tieAngle: -Math.PI / 2 - 0.7,
    tieWave: 2,
    eyes: "spiral",
    mouth: "dizzy",
    rotor: null,
    loose: { x: -70, y: -250, angle: 2.5 },
  }),
};

function torsoPath() {
  const p = new Path2D();
  p.moveTo(-34, -40);
  p.bezierCurveTo(-16, -49, 22, -49, 38, -40);
  p.bezierCurveTo(51, -32, 57, -8, 55, 16);
  p.bezierCurveTo(53, 37, 36, 49, 2, 49);
  p.bezierCurveTo(-34, 49, -53, 37, -53, 14);
  p.bezierCurveTo(-53, -10, -48, -32, -34, -40);
  p.closePath();
  return p;
}

function headPath() {
  const p = new Path2D();
  p.moveTo(4, -63);
  p.bezierCurveTo(34, -64, 58, -46, 64, -14);
  p.bezierCurveTo(68, 8, 60, 32, 46, 46);
  p.bezierCurveTo(32, 60, 8, 66, -14, 62);
  p.quadraticCurveTo(-24, 70, -38, 72);
  p.quadraticCurveTo(-37, 64, -43, 59);
  p.quadraticCurveTo(-56, 64, -68, 62);
  p.quadraticCurveTo(-62, 54, -64, 47);
  p.quadraticCurveTo(-76, 45, -86, 38);
  p.quadraticCurveTo(-75, 30, -73, 22);
  p.bezierCurveTo(-82, -6, -66, -42, -42, -56);
  p.bezierCurveTo(-34, -60, -27, -62, -21, -63);
  p.quadraticCurveTo(-18, -73, -7, -80);
  p.quadraticCurveTo(-10, -71, -6, -65);
  p.quadraticCurveTo(0, -73, 11, -75);
  p.quadraticCurveTo(5, -69, 4, -63);
  p.closePath();
  return p;
}

function muzzlePath() {
  const p = new Path2D();
  p.moveTo(30, 6);
  p.bezierCurveTo(36, -14, 62, -20, 82, -16);
  p.bezierCurveTo(100, -12, 106, 6, 96, 20);
  p.bezierCurveTo(86, 32, 56, 36, 40, 29);
  p.bezierCurveTo(30, 24, 28, 14, 30, 6);
  p.closePath();
  return p;
}

function nosePath() {
  const p = new Path2D();
  p.moveTo(84, -15);
  p.bezierCurveTo(94, -18, 104, -12, 102, -5);
  p.bezierCurveTo(100, 3, 93, 7, 89, 7);
  p.bezierCurveTo(83, 6, 79, -3, 80, -9);
  p.bezierCurveTo(80, -12, 82, -14, 84, -15);
  p.closePath();
  return p;
}

/** @param {"grin" | "shout" | "dizzy"} kind */
function mouthPath(kind) {
  const p = new Path2D();
  if (kind === "shout") {
    p.moveTo(48, 20);
    p.bezierCurveTo(60, 26, 80, 26, 92, 18);
    p.bezierCurveTo(94, 40, 82, 58, 68, 58);
    p.bezierCurveTo(54, 58, 46, 40, 48, 20);
  } else if (kind === "dizzy") {
    p.moveTo(50, 24);
    p.bezierCurveTo(60, 30, 78, 28, 90, 22);
    p.bezierCurveTo(88, 34, 78, 42, 66, 42);
    p.bezierCurveTo(56, 42, 50, 34, 50, 24);
  } else {
    p.moveTo(50, 22);
    p.bezierCurveTo(62, 29, 80, 28, 92, 19);
    p.bezierCurveTo(92, 36, 80, 50, 66, 50);
    p.bezierCurveTo(54, 50, 48, 36, 50, 22);
  }
  p.closePath();
  return p;
}

function earPath() {
  const p = new Path2D();
  p.moveTo(-25, 2);
  p.bezierCurveTo(-24, -24, -13, -50, -2, -63);
  p.bezierCurveTo(3, -68, 10, -65, 12, -58);
  p.bezierCurveTo(19, -38, 23, -16, 25, 2);
  p.closePath();
  return p;
}

function innerEarPath() {
  const p = new Path2D();
  p.moveTo(-13, -2);
  p.bezierCurveTo(-12, -20, -6, -38, 1, -50);
  p.bezierCurveTo(7, -36, 12, -18, 13, -2);
  p.closePath();
  return p;
}

function tailPath() {
  return smoothClosed([
    [6, 8], [-8, 16], [-28, 14], [-44, 0], [-48, -20], [-40, -38], [-22, -46], [-6, -42], [2, -32],
    [-6, -26], [-16, -30], [-12, -18], [0, -10],
  ]);
}

function shoePath() {
  return smoothClosed([[-13, 30], [-14, 47], [-2, 55], [20, 54], [35, 47], [32, 35], [14, 30]]);
}

/** Tie as a fluttering ribbon from the knot. */
function tiePath(angle, wave, len) {
  const dir = [Math.cos(angle), Math.sin(angle)];
  const nrm = [-dir[1], dir[0]];
  const left = [];
  const right = [];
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
  const tip = [dir[0] * len + nrm[0] * offTip, dir[1] * len + nrm[1] * offTip];
  const p = new Path2D();
  p.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < left.length; i++) p.lineTo(left[i][0], left[i][1]);
  p.lineTo(tip[0], tip[1]);
  for (let i = right.length - 1; i >= 0; i--) p.lineTo(right[i][0], right[i][1]);
  p.closePath();
  return { path: p, left, right };
}

/** @param {Limb} limb */
function limbJoints(limb) {
  const [x0, y0] = limb.from;
  const ex = x0 + Math.cos(limb.a1) * limb.l1;
  const ey = y0 + Math.sin(limb.a1) * limb.l1;
  const wx = ex + Math.cos(limb.a2) * limb.l2;
  const wy = ey + Math.sin(limb.a2) * limb.l2;
  return { x0, y0, ex, ey, wx, wy };
}

const ID = new DOMMatrix();

/** @param {Limb} limb @param {boolean} grip */
function armParts(limb, grip) {
  const j = limbJoints(limb);
  const cuffLen = 9;
  const cx = j.wx + Math.cos(limb.a2) * cuffLen;
  const cy = j.wy + Math.sin(limb.a2) * cuffLen;
  const px = cx + Math.cos(limb.a2) * 11;
  const py = cy + Math.sin(limb.a2) * 11;
  return [
    { path: capsule(j.x0, j.y0, j.ex, j.ey, 16, 15), m: ID, tone: tone(SUIT, 7) },
    {
      path: capsule(j.ex, j.ey, j.wx, j.wy, 15, 13),
      m: ID,
      tone: tone(SUIT, 7),
      detail: (ctx) => {
        ctx.strokeStyle = SUIT.deep;
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        const mx = (j.ex + j.wx) / 2;
        const my = (j.ey + j.wy) / 2;
        const nx = -Math.sin(limb.a2) * 8;
        const ny = Math.cos(limb.a2) * 8;
        ctx.beginPath();
        ctx.moveTo(mx - nx, my - ny);
        ctx.quadraticCurveTo(mx + Math.cos(limb.a2) * 6, my + Math.sin(limb.a2) * 6, mx + nx, my + ny);
        ctx.stroke();
      },
    },
    { path: capsule(j.wx, j.wy, cx, cy, 13.5), m: ID, tone: tone(SHIRT, 4) },
    {
      path: ellipse(px, py, 16, 15, limb.a2),
      m: ID,
      tone: tone(FUR_CREAM, 6),
      detail: grip
        ? (ctx) => {
            ctx.strokeStyle = INK;
            ctx.lineWidth = 3.2;
            ctx.lineCap = "round";
            for (const k of [-5, 3]) {
              ctx.beginPath();
              ctx.moveTo(px + k - 2, py - 9);
              ctx.quadraticCurveTo(px + k + 4, py, px + k - 1, py + 9);
              ctx.stroke();
            }
          }
        : undefined,
    },
  ];
}

/** @param {[number, number]} hip @param {number} dir */
function legParts(hip, dir) {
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

/** @param {Pose} pose */
function faceDetail(pose) {
  return (ctx) => {
    ctx.fillStyle = FUR_CREAM.base;
    const mask = new Path2D();
    mask.moveTo(-90, 46);
    mask.bezierCurveTo(-64, 26, -34, 22, -16, 32);
    mask.bezierCurveTo(-4, 18, 12, 8, 30, 4);
    mask.bezierCurveTo(48, 0, 66, 2, 76, 10);
    mask.lineTo(80, 90);
    mask.lineTo(-90, 90);
    mask.closePath();
    ctx.fill(mask);
    ctx.save();
    ctx.clip(mask);
    ctx.fillStyle = FUR_CREAM.shade;
    ctx.fill(ellipse(20, 66, 70, 22));
    ctx.restore();

    ctx.fillStyle = FUR.light;
    ctx.globalAlpha = 0.9;
    ctx.fill(ellipse(-26, -40, 24, 10, -0.3));
    ctx.globalAlpha = 1;

    ctx.fillStyle = FUR_CREAM.base;
    ctx.fill(ellipse(-14, -33, 10, 6.5, -0.25));
    ctx.fill(ellipse(34, -36, 7.5, 5, -0.1));

    ctx.fillStyle = FACE.blush;
    ctx.fill(ellipse(-30, 20, 15, 8, -0.1));

    drawEyes(ctx, pose.eyes);
  };
}

/** @param {CanvasRenderingContext2D} ctx @param {"open" | "squint" | "spiral"} kind */
function drawEyes(ctx, kind) {
  const eyes = [
    { x: -9, y: -8, rx: 15, ry: 19.5 },
    { x: 36, y: -10, rx: 11, ry: 17 },
  ];
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (kind === "squint") {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.5;
    for (const e of eyes) {
      ctx.beginPath();
      ctx.moveTo(e.x - e.rx, e.y + 4);
      ctx.quadraticCurveTo(e.x, e.y - e.ry * 1.1, e.x + e.rx, e.y + 4);
      ctx.stroke();
    }
    return;
  }
  if (kind === "spiral") {
    for (const e of eyes) {
      ctx.fillStyle = "#ffffff";
      ctx.fill(ellipse(e.x, e.y, e.rx + 3, e.ry + 2));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.stroke(ellipse(e.x, e.y, e.rx + 3, e.ry + 2));
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 5; a += 0.2) {
        const r = (a / (Math.PI * 5)) * e.rx;
        const x = e.x + Math.cos(a) * r;
        const y = e.y + Math.sin(a) * r * (e.ry / e.rx);
        if (a === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    return;
  }
  for (const e of eyes) {
    ctx.fillStyle = FACE.eye;
    ctx.fill(ellipse(e.x, e.y, e.rx, e.ry));
    ctx.save();
    ctx.clip(ellipse(e.x, e.y, e.rx, e.ry));
    ctx.fillStyle = "#6a3a22";
    ctx.fill(ellipse(e.x + 2, e.y + e.ry * 0.95, e.rx * 0.8, e.ry * 0.45));
    ctx.restore();
    ctx.fillStyle = "#ffffff";
    ctx.fill(ellipse(e.x - e.rx * 0.3, e.y - e.ry * 0.36, e.rx * 0.42, e.ry * 0.34));
    ctx.fill(ellipse(e.x + e.rx * 0.38, e.y + e.ry * 0.3, e.rx * 0.16, e.ry * 0.13));
  }
}

/** @param {"grin" | "shout" | "dizzy"} kind */
function mouthDetail(kind) {
  return (ctx) => {
    ctx.fillStyle = FACE.tongue;
    if (kind === "dizzy") {
      ctx.fill(ellipse(76, 44, 11, 16, -0.5));
      return;
    }
    ctx.fill(ellipse(68, kind === "shout" ? 56 : 49, 17, 12));
    ctx.fillStyle = FACE.tongueShade;
    ctx.fillRect(67, 38, 2.5, 20);
  };
}

function torsoDetail() {
  return (ctx) => {
    ctx.strokeStyle = INK;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    const shirt = new Path2D();
    shirt.moveTo(-14, -50);
    shirt.lineTo(28, -50);
    shirt.lineTo(10, -6);
    shirt.closePath();
    ctx.fillStyle = SHIRT.base;
    ctx.fill(shirt);

    const lapelL = new Path2D();
    lapelL.moveTo(-14, -50);
    lapelL.lineTo(10, -6);
    lapelL.lineTo(-6, -10);
    lapelL.lineTo(-24, -36);
    lapelL.closePath();
    ctx.fillStyle = SUIT.light;
    ctx.fill(lapelL);
    ctx.lineWidth = 3.5;
    ctx.stroke(lapelL);

    const lapelR = new Path2D();
    lapelR.moveTo(28, -50);
    lapelR.lineTo(10, -6);
    lapelR.lineTo(24, -12);
    lapelR.lineTo(37, -40);
    lapelR.closePath();
    ctx.fillStyle = SUIT.shade;
    ctx.fill(lapelR);
    ctx.stroke(lapelR);

    ctx.beginPath();
    ctx.moveTo(10, -6);
    ctx.lineTo(12, 40);
    ctx.lineWidth = 3.5;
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

    ctx.fillStyle = SUIT.deep;
    ctx.globalAlpha = 0.85;
    ctx.fill(ellipse(8, -50, 58, 16));
    ctx.globalAlpha = 1;
  };
}

function tailPart() {
  return {
    path: tailPath(),
    m: mat(-44, 16, -0.15),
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

/** Striped tie ribbon and its knot. @param {Pose} pose */
function tieParts(pose) {
  const tie = tiePath(pose.tieAngle, pose.tieWave, 66);
  const knot = new Path2D();
  knot.moveTo(-8, -7);
  knot.lineTo(8, -7);
  knot.lineTo(5, 6);
  knot.lineTo(-5, 6);
  knot.closePath();
  return [
    {
      path: tie.path,
      m: mat(9, -36),
      tone: tone(TIE, 5),
      detail: (ctx) => {
        ctx.strokeStyle = BRAND.mint;
        ctx.lineWidth = 4.5;
        for (const i of [2, 4, 6]) {
          ctx.beginPath();
          ctx.moveTo(tie.left[i][0], tie.left[i][1]);
          ctx.lineTo(tie.right[i - 1][0], tie.right[i - 1][1]);
          ctx.stroke();
        }
      },
    },
    { path: knot, m: mat(9, -38), tone: tone(TIE, 3) },
  ];
}

/** Ears behind the head, then head, muzzle, mouth, nose. @param {Pose} pose @param {DOMMatrix} head */
function headParts(pose, head) {
  const innerEar = (ctx) => {
    ctx.fillStyle = FACE.innerEar;
    ctx.fill(innerEarPath());
  };
  return [
    { path: earPath(), m: head.multiply(mat(26, -50, 0.08 + pose.earBlow * 0.6, 0.82, 1)), tone: tone(FUR, 7), detail: innerEar },
    {
      path: earPath(),
      m: head.multiply(mat(-36, -44, -0.34 + pose.earBlow)),
      tone: tone(FUR, 8),
      detail: (ctx) => {
        innerEar(ctx);
        ctx.strokeStyle = FUR_CREAM.base;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-6, -8);
        ctx.lineTo(-2, -22);
        ctx.moveTo(4, -6);
        ctx.lineTo(5, -18);
        ctx.stroke();
      },
    },
    { path: headPath(), m: head, tone: toneRim(FUR, 15, "#ffc08a"), detail: faceDetail(pose) },
    { path: muzzlePath(), m: head, tone: tone(FUR_CREAM, 8), line: "inner", lineWidth: 4 },
    { path: mouthPath(pose.mouth), m: head, fill: FACE.mouth, detail: mouthDetail(pose.mouth), line: "inner", lineWidth: 4.5 },
    {
      path: nosePath(),
      m: head,
      fill: FACE.nose,
      line: "inner",
      lineWidth: 3,
      detail: (ctx) => {
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.fill(ellipse(88, -10, 5, 2.8, -0.3));
      },
    },
  ];
}

/**
 * Builds the figure parts back to front for a pose.
 * @param {Pose} pose
 * @returns {import("./draw-kit.js").Part[]}
 */
function buildParts(pose) {
  const [hx, hy] = pose.headAt;
  const head = mat(hx, hy, pose.headTilt, HEAD_SCALE);
  const holding = Boolean(pose.rotor);
  const grip = pose.rotor ? gripPaths(pose.rotor.x, pose.rotor.y, ROTOR_GRIP) : null;
  return [
    ...legParts([17, 38], pose.farLeg),
    ...(grip ? [{ path: grip.grip, m: ID, tone: grip.tone }, { path: grip.knob, m: ID, tone: grip.tone }] : []),
    ...armParts(pose.farArm, holding && pose.farArm.a2 < -1),
    ...(pose.nearArmLayer === "back" ? armParts(pose.nearArm, holding) : []),
    tailPart(),
    ...legParts([-12, 40], pose.nearLeg),
    { path: torsoPath(), m: ID, tone: toneRim(SUIT, 12, "#5d86c4"), detail: torsoDetail() },
    ...(pose.nearArmLayer === "front" ? armParts(pose.nearArm, false) : []),
    ...tieParts(pose),
    ...headParts(pose, head),
    ...(pose.nearArmLayer === "top" ? armParts(pose.nearArm, holding) : []),
  ];
}

/**
 * Draws the CEO. The whole figure is ink-outlined, cel-shaded and posed in one call.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, scale?: number, pose: Pose, t?: number }} o
 */
export function drawCeo(ctx, o) {
  const { pose } = o;
  const s = o.scale ?? 1;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(pose.tilt);
  ctx.scale(s * pose.squash[0], s * pose.squash[1]);
  const rotor = pose.rotor && {
    cx: pose.rotor.x,
    cy: pose.rotor.y,
    radius: 172,
    stub: 30,
    angle: pose.rotor.angle,
    k: 0.24,
    blur: pose.rotor.blur,
    outer: LINES.outer,
    inner: LINES.inner,
  };
  if (rotor) drawRotor(ctx, { ...rotor, layer: "back" });
  drawFigure(ctx, buildParts(pose), LINES);
  if (rotor) drawRotor(ctx, { ...rotor, layer: "front" });
  if (pose.loose) {
    drawTonfa(ctx, { x: pose.loose.x, y: pose.loose.y, angle: pose.loose.angle, length: 170, outer: LINES.outer, inner: LINES.inner });
  }
  ctx.restore();
}

/** Jagged impact flash where the CEO met the partition. */
export function drawImpact(ctx, x, y, r) {
  const star = (rad, inner) => {
    const p = new Path2D();
    const n = 9;
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2 + 0.2;
      const rr = i % 2 === 0 ? rad * (0.85 + 0.15 * Math.sin(i * 2.3)) : rad * inner;
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (i === 0) p.moveTo(px, py);
      else p.lineTo(px, py);
    }
    p.closePath();
    return p;
  };
  const outer = star(r, 0.55);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = r * 0.12;
  ctx.stroke(outer);
  ctx.fillStyle = "#ffffff";
  ctx.fill(outer);
  ctx.fillStyle = GOLD.light;
  ctx.fill(star(r * 0.55, 0.5));
  ctx.restore();
}

/** Stars circling the head after a crash. */
export function drawDizzyStars(ctx, x, y, t, scale = 1) {
  for (let i = 0; i < 3; i++) {
    const a = t * 3 + (i * Math.PI * 2) / 3;
    const sx = x + Math.cos(a) * 80 * scale;
    const sy = y + Math.sin(a) * 22 * scale;
    const p = sparkle(sx, sy, 18 * scale, 0.22);
    ctx.fillStyle = GOLD.base;
    ctx.fill(p);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4 * scale;
    ctx.stroke(p);
  }
}
