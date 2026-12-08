import { alpha, createLayer, ellipsePath, rotate, smoothPath, type Ctx, type Layer, type Pt } from "./canvas";
import { CEO_COLORS as C, LIGHT } from "./palette";
import { drawRotorGrip, drawRotorTop, type RotorSpec } from "./tonfa";

export type PoseName = "fly" | "boost" | "crash";
type Eyes = "deadpan" | "focused" | "squeeze";
type Mouth = "smirk" | "set" | "open";

interface Leg {
  readonly hip: Pt;
  readonly ankle: Pt;
  readonly toe: number;
}

export interface PoseSpec {
  readonly lean: number;
  readonly stretch: number;
  readonly head: Pt;
  readonly headTilt: number;
  readonly eyes: Eyes;
  readonly mouth: Mouth;
  readonly earsBack: number;
  readonly farLeg: Leg;
  readonly nearLeg: Leg;
  readonly tie: readonly Pt[];
  readonly nearArm: readonly Pt[];
  readonly handInPocket: boolean;
  readonly hub: Pt;
  readonly holdsRotor: boolean;
  readonly tail: number;
}

const P = (x: number, y: number): Pt => ({ x, y });

export const POSES: Readonly<Record<PoseName, PoseSpec>> = {
  fly: {
    lean: 0.16,
    stretch: 1,
    head: P(3, -17),
    headTilt: -0.05,
    eyes: "deadpan",
    mouth: "smirk",
    earsBack: -0.14,
    farLeg: { hip: P(1.4, 8.4), ankle: P(-2.6, 17.4), toe: 0.55 },
    nearLeg: { hip: P(-3.6, 8.6), ankle: P(-8.8, 16.4), toe: 0.75 },
    tie: [P(4.5, -2.6), P(4.7, 1.4), P(4.1, 5.4), P(2, 9.4), P(-1.8, 12.6)],
    nearArm: [P(-6.6, -4.6), P(-12, 1.6), P(-6.2, 6.2)],
    handInPocket: true,
    hub: P(1.5, -44),
    holdsRotor: true,
    tail: 0,
  },
  boost: {
    lean: 0.04,
    stretch: 1.1,
    head: P(3, -17.5),
    headTilt: -0.1,
    eyes: "focused",
    mouth: "set",
    earsBack: -0.5,
    farLeg: { hip: P(1.4, 8), ankle: P(-0.6, 13.6), toe: 0.2 },
    nearLeg: { hip: P(-3.6, 8.2), ankle: P(-7.4, 12.6), toe: 0.35 },
    tie: [P(4.5, -2.6), P(4.2, 2.2), P(2.2, 6.8), P(-0.8, 10.8), P(-3.4, 14.6)],
    nearArm: [P(-6.8, -4.4), P(-11.4, 0.8), P(-15.2, 5.2)],
    handInPocket: false,
    hub: P(1.5, -47),
    holdsRotor: true,
    tail: -0.2,
  },
  crash: {
    lean: -0.4,
    stretch: 0.88,
    head: P(2.4, -16.4),
    headTilt: 0.12,
    eyes: "squeeze",
    mouth: "open",
    earsBack: 0.4,
    farLeg: { hip: P(1.4, 8.2), ankle: P(6.8, 14.6), toe: -0.3 },
    nearLeg: { hip: P(-3.6, 8.4), ankle: P(0.6, 17.2), toe: -0.1 },
    tie: [P(4.5, -2.6), P(7.4, -4.2), P(10.4, -3.2), P(13.2, -5.2), P(16, -4.4)],
    nearArm: [P(-6.8, -4.4), P(-12, -9.8), P(-10.6, -17.6)],
    handInPocket: false,
    hub: P(1.5, -44),
    holdsRotor: false,
    tail: 0.35,
  },
};

function fillPath(ctx: Ctx, path: Path2D, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.fill(path);
}

const SKULL = new Path2D(
  "M -1.5 -13.4 C 5.6 -14.2 10.8 -11 12.1 -5.8 C 13.9 -4.6 16.2 -4 18.2 -3 C 20.6 -1.9 21.7 0.4 21.3 2.4 C 20.9 4.6 18.6 5.9 15.8 6.3 " +
    "C 15.4 8.3 14 9.7 12.2 10.2 Q 12 11.2 10 11.6 Q 8.8 10.6 7.2 11 Q 5.6 12.4 3.4 12 Q 1.6 11.3 0 12 Q -2.4 12.9 -4.4 11.6 " +
    "Q -6 11.4 -7.6 11.6 Q -10.4 11.2 -12.4 9.6 Q -14.4 9.8 -15.2 8 Q -15.2 6.8 -15.8 5.4 C -16.8 -1.6 -13.6 -11.4 -1.5 -13.4 Z",
);
const MASK = new Path2D(
  "M 11.6 -2.6 C 14.5 -1.4 18 -0.8 21 0.6 L 25 3 L 24 9 L 14 16 L -12 16 L -17 10 C -15.5 6.4 -14.4 4.2 -11.6 3.2 " +
    "C -9 4.4 -6.2 4.6 -3.6 3.6 C -1.4 2.8 0.6 1.4 2.6 1.6 C 5 1.8 6.5 0.8 8.4 -0.4 C 9.6 -1.2 10.6 -2.2 11.6 -2.6 Z",
);
const NEAR_EAR = new Path2D("M -13.4 -4.6 C -14.6 -11 -13.6 -16.8 -11.3 -20.4 Q -10.3 -21.3 -9.4 -20.2 C -7 -16.8 -4.6 -14 -2 -11.6 Z");
const NEAR_EAR_IN = new Path2D("M -11.6 -8.2 C -12.2 -12.6 -11.8 -15.8 -10.7 -18 C -9 -15.4 -7.2 -13.2 -5.2 -11.2 Z");
const FAR_EAR = new Path2D("M 1.6 -13.2 C 3.2 -16.2 5.2 -18.9 7.3 -21 Q 8.2 -21.7 8.7 -20.6 C 9.7 -17 10.2 -12.8 10.5 -8.8 Z");
const FAR_EAR_IN = new Path2D("M 3.9 -12.4 C 5.1 -14.8 6.4 -16.8 7.9 -18.4 C 8.5 -15.8 8.9 -13.2 9 -10.8 Z");
const NOSE = new Path2D("M 18.1 -1 C 18.8 -2.4 21.5 -2.3 22 -0.7 C 22.3 0.7 21.1 2.1 20.1 2.1 C 18.8 2.1 17.8 0.7 18.1 -1 Z");
const TORSO = new Path2D("M -8.6 -6.8 C -4 -9.4 5 -9.4 9.6 -6.2 C 11.8 -1.5 12 4.6 10.4 9.6 C 5.4 11.8 -4.4 11.8 -9.8 9.8 C -11.4 4.2 -11.2 -2.2 -8.6 -6.8 Z");

function drawEar(ctx: Ctx, outer: Path2D, inner: Path2D, base: Pt, angle: number): void {
  ctx.save();
  ctx.translate(base.x, base.y);
  ctx.rotate(angle);
  ctx.translate(-base.x, -base.y);
  const g = ctx.createLinearGradient(-14, 0, 10, 0);
  g.addColorStop(0, C.furShade);
  g.addColorStop(1, C.fur);
  fillPath(ctx, outer, g);
  fillPath(ctx, inner, C.innerEar);
  ctx.restore();
}

function drawEyes(ctx: Ctx, eyes: Eyes): void {
  ctx.fillStyle = C.eye;
  if (eyes === "squeeze") {
    ctx.lineWidth = 1.15;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = C.eye;
    ctx.beginPath();
    ctx.moveTo(-6.6, -4.6);
    ctx.lineTo(-3.0, -2.6);
    ctx.lineTo(-6.2, -0.6);
    ctx.moveTo(8.6, -4.8);
    ctx.lineTo(5.6, -3.0);
    ctx.lineTo(8.4, -1.2);
    ctx.stroke();
    return;
  }
  const focused = eyes === "focused";
  const near = focused ? [P(-7, -4.3), P(-1.2, -2.7)] : [P(-6.9, -3.1), P(-1.2, -3.3)];
  const far = focused ? [P(4.6, -2.6), P(8.6, -4.4)] : [P(4.6, -3.4), P(8.5, -3.6)];
  const depth = focused ? 1.5 : 0;
  ctx.beginPath();
  ctx.moveTo(near[0]?.x ?? 0, near[0]?.y ?? 0);
  ctx.lineTo(near[1]?.x ?? 0, near[1]?.y ?? 0);
  ctx.quadraticCurveTo(-2.4, 0.1 + depth * 0.4, -4.4, -0.2 + depth * 0.3);
  ctx.quadraticCurveTo(-6.6, -0.6, near[0]?.x ?? 0, near[0]?.y ?? 0);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(far[0]?.x ?? 0, far[0]?.y ?? 0);
  ctx.lineTo(far[1]?.x ?? 0, far[1]?.y ?? 0);
  ctx.quadraticCurveTo(8, -0.9 + depth * 0.3, 6.1, -1.1 + depth * 0.3);
  ctx.quadraticCurveTo(4.7, -1.5, far[0]?.x ?? 0, far[0]?.y ?? 0);
  ctx.fill();
  ctx.lineWidth = 1.15;
  ctx.lineCap = "round";
  ctx.strokeStyle = C.furDeep;
  ctx.beginPath();
  ctx.moveTo((near[0]?.x ?? 0) - 0.5, (near[0]?.y ?? 0) - 0.1);
  ctx.lineTo((near[1]?.x ?? 0) + 0.4, near[1]?.y ?? 0);
  ctx.moveTo((far[0]?.x ?? 0) - 0.3, far[0]?.y ?? 0);
  ctx.lineTo((far[1]?.x ?? 0) + 0.4, (far[1]?.y ?? 0) - 0.1);
  ctx.stroke();
  if (focused) {
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-7, -6.6);
    ctx.lineTo(-2.4, -5);
    ctx.moveTo(4.8, -5.4);
    ctx.lineTo(8.6, -7);
    ctx.stroke();
  }
  ctx.fillStyle = alpha(C.cream, 0.9);
  ellipsePath(ctx, -2.9, -1.3, 0.6, 0.48);
  ctx.fill();
  ellipsePath(ctx, 7, -2.0, 0.42, 0.36);
  ctx.fill();
}

function drawMouth(ctx: Ctx, mouth: Mouth): void {
  ctx.strokeStyle = C.furDeep;
  ctx.lineWidth = 0.7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(20.1, 2.2);
  ctx.lineTo(19.8, 3.4);
  if (mouth === "smirk") ctx.quadraticCurveTo(17.8, 4.7, 15.4, 3.8);
  if (mouth === "set") ctx.lineTo(15.6, 4.5);
  ctx.stroke();
  if (mouth === "open") {
    ellipsePath(ctx, 17.8, 5.0, 2.2, 1.6, 0.1);
    ctx.fillStyle = C.furDeep;
    ctx.fill();
    ellipsePath(ctx, 17.6, 5.7, 1.3, 0.7);
    ctx.fillStyle = "#d9776b";
    ctx.fill();
  }
}

function drawHead(ctx: Ctx, pose: PoseSpec): void {
  ctx.save();
  ctx.translate(pose.head.x, pose.head.y);
  ctx.rotate(pose.headTilt);
  drawEar(ctx, NEAR_EAR, NEAR_EAR_IN, P(-8, -8.6), pose.earsBack);
  drawEar(ctx, FAR_EAR, FAR_EAR_IN, P(6, -10.6), pose.earsBack * 0.8);
  const fur = ctx.createLinearGradient(-16, -4, 20, 4);
  fur.addColorStop(0, C.furShade);
  fur.addColorStop(0.42, C.fur);
  fur.addColorStop(1, C.furLight);
  fillPath(ctx, SKULL, fur);
  ctx.save();
  ctx.clip(SKULL);
  const cream = ctx.createLinearGradient(-16, 0, 18, 0);
  cream.addColorStop(0, C.creamShade);
  cream.addColorStop(0.45, C.cream);
  fillPath(ctx, MASK, cream);
  const under = ctx.createRadialGradient(-5, 15, 2, -5, 15, 12);
  under.addColorStop(0, alpha("#b88a58", 0.55));
  under.addColorStop(1, alpha("#b88a58", 0));
  ctx.fillStyle = under;
  ctx.fillRect(-17, 3, 30, 12);
  const brow = ctx.createRadialGradient(-3.5, -1.5, 0, -3.5, -1.5, 5);
  brow.addColorStop(0, alpha(C.furDeep, 0.28));
  brow.addColorStop(1, alpha(C.furDeep, 0));
  ctx.fillStyle = brow;
  ctx.fillRect(-10, -7, 13, 11);
  const crown = ctx.createRadialGradient(6, -9, 0, 6, -9, 12);
  crown.addColorStop(0, alpha(C.furLight, 0.55));
  crown.addColorStop(1, alpha(C.furLight, 0));
  ctx.fillStyle = crown;
  ctx.fillRect(-16, -14, 40, 30);
  ctx.restore();
  ctx.fillStyle = C.cream;
  ellipsePath(ctx, -4.2, -7.0, 1.7, 1.0, -0.1);
  ctx.fill();
  ellipsePath(ctx, 6.5, -7.6, 1.2, 0.78, -0.15);
  ctx.fill();
  drawEyes(ctx, pose.eyes);
  fillPath(ctx, NOSE, C.nose);
  ellipsePath(ctx, 20.4, -1.1, 0.85, 0.45, -0.2);
  ctx.fillStyle = alpha(C.cream, 0.55);
  ctx.fill();
  drawMouth(ctx, pose.mouth);
  ctx.restore();
}

function drawLeg(ctx: Ctx, leg: Leg, cloth: string): void {
  ctx.beginPath();
  ctx.moveTo(leg.hip.x, leg.hip.y);
  ctx.lineTo(leg.ankle.x, leg.ankle.y);
  ctx.lineWidth = 4.6;
  ctx.lineCap = "round";
  ctx.strokeStyle = cloth;
  ctx.stroke();
  const shoe = { x: leg.ankle.x + Math.cos(leg.toe) * 1.8, y: leg.ankle.y + Math.sin(leg.toe) * 1.8 + 0.6 };
  ellipsePath(ctx, shoe.x, shoe.y, 3.5, 2.1, leg.toe);
  ctx.fillStyle = C.shoe;
  ctx.fill();
  ellipsePath(ctx, shoe.x + Math.cos(leg.toe) * 1.2, shoe.y - 0.9, 1.4, 0.5, leg.toe);
  ctx.fillStyle = alpha("#9fb3b6", 0.55);
  ctx.fill();
}

function drawTail(ctx: Ctx, curl: number): void {
  ctx.save();
  ctx.translate(-9.6, 3.2);
  ctx.rotate(curl);
  const spine = [P(0, 0), P(-4, -0.8), P(-6.6, -4.8), P(-5.4, -9), P(-1.6, -10), P(0.6, -7.4), P(-0.8, -5)];
  smoothPath(ctx, spine);
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.strokeStyle = C.fur;
  ctx.stroke();
  smoothPath(ctx, spine.slice(2).map((p) => P(p.x * 0.72 - 0.9, p.y * 0.72 - 1.6)));
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = C.cream;
  ctx.stroke();
  ctx.restore();
}

function drawTorso(ctx: Ctx): void {
  const suit = ctx.createLinearGradient(-11, 0, 12, 0);
  suit.addColorStop(0, C.suitShade);
  suit.addColorStop(0.55, C.suit);
  suit.addColorStop(1, C.suitLight);
  fillPath(ctx, TORSO, suit);
  ctx.beginPath();
  ctx.moveTo(0.6, -7.6);
  ctx.lineTo(7.6, -7.2);
  ctx.lineTo(4.6, 2.8);
  ctx.closePath();
  ctx.fillStyle = C.shirt;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.lineJoin = "round";
  ctx.strokeStyle = C.suitLight;
  ctx.beginPath();
  ctx.moveTo(0.4, -7.4);
  ctx.lineTo(4.6, 2.9);
  ctx.lineTo(7.8, -7);
  ctx.stroke();
  ellipsePath(ctx, 5.4, 5.6, 0.7, 0.7);
  ctx.fillStyle = C.suitShade;
  ctx.fill();
}

function tieOutline(spine: readonly Pt[]): readonly Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  const n = spine.length;
  spine.forEach((p, i) => {
    const prev = spine[i - 1] ?? p;
    const next = spine[i + 1] ?? p;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const w = i === n - 1 ? 0 : 1.1 + (i / (n - 1)) * 1.1;
    left.push(P(p.x - (dy / len) * w, p.y + (dx / len) * w));
    right.push(P(p.x + (dy / len) * w, p.y - (dx / len) * w));
  });
  return [...left, ...right.reverse()];
}

function drawTie(ctx: Ctx, spine: readonly Pt[]): void {
  const outline = tieOutline(spine);
  smoothPath(ctx, [...outline, outline[0] ?? P(0, 0)]);
  ctx.closePath();
  ctx.fillStyle = C.tie;
  ctx.fill();
  smoothPath(ctx, spine.slice(0, -1).map((p) => P(p.x + 0.4, p.y - 0.5)));
  ctx.lineWidth = 0.7;
  ctx.lineCap = "round";
  ctx.strokeStyle = alpha(C.tieLight, 0.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(3.0, -5.2);
  ctx.lineTo(6.0, -5.0);
  ctx.lineTo(5.3, -2.4);
  ctx.lineTo(3.7, -2.4);
  ctx.closePath();
  ctx.fillStyle = C.tie;
  ctx.fill();
}

// A fist closed around a vertical grip: the finger creases run across it, not along it.
function drawPaw(ctx: Ctx, at: Pt, radius: number): void {
  ellipsePath(ctx, at.x, at.y, radius * 1.05, radius * 0.95);
  ctx.fillStyle = C.fur;
  ctx.fill();
  ellipsePath(ctx, at.x + radius * 0.35, at.y + radius * 0.05, radius * 0.6, radius * 0.75);
  ctx.fillStyle = alpha(C.furLight, 0.7);
  ctx.fill();
  ctx.lineWidth = 0.5;
  ctx.lineCap = "round";
  ctx.strokeStyle = alpha(C.furDeep, 0.85);
  ctx.beginPath();
  for (const k of [-0.32, 0.1, 0.5]) {
    ctx.moveTo(at.x - radius * 0.1, at.y + radius * k);
    ctx.quadraticCurveTo(at.x + radius * 0.5, at.y + radius * (k + 0.12), at.x + radius * 0.95, at.y + radius * k);
  }
  ctx.stroke();
}

function drawArm(ctx: Ctx, points: readonly Pt[], inPocket: boolean): void {
  smoothPath(ctx, points);
  ctx.lineWidth = 4.3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = C.suit;
  ctx.stroke();
  smoothPath(ctx, points.slice(0, -1).map((p) => P(p.x + 0.9, p.y - 0.9)));
  ctx.lineWidth = 1;
  ctx.strokeStyle = alpha(C.suitLight, 0.8);
  ctx.stroke();
  const paw = points[points.length - 1];
  const before = points[points.length - 2];
  if (!paw || !before) return;
  if (inPocket) {
    ctx.beginPath();
    ctx.moveTo(paw.x - 2.6, paw.y + 0.6);
    ctx.lineTo(paw.x + 2.2, paw.y - 0.2);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = C.suitShade;
    ctx.stroke();
    return;
  }
  const dx = paw.x - before.x;
  const dy = paw.y - before.y;
  const len = Math.hypot(dx, dy) || 1;
  const cuff = P(paw.x - (dx / len) * 2.6, paw.y - (dy / len) * 2.6);
  ctx.beginPath();
  ctx.moveTo(cuff.x - (dx / len) * 0.8, cuff.y - (dy / len) * 0.8);
  ctx.lineTo(cuff.x + (dx / len) * 0.6, cuff.y + (dy / len) * 0.6);
  ctx.lineWidth = 4.4;
  ctx.lineCap = "butt";
  ctx.strokeStyle = C.cuff;
  ctx.stroke();
  drawPaw(ctx, paw, 2.5);
}

function drawRaisedArm(ctx: Ctx, pose: PoseSpec): void {
  const paw = P(pose.hub.x, pose.hub.y + 8.6);
  ctx.beginPath();
  ctx.moveTo(paw.x + 0.2, paw.y + 2);
  ctx.lineTo(paw.x + 1.4, paw.y + 14);
  ctx.lineWidth = 4.3;
  ctx.lineCap = "round";
  ctx.strokeStyle = C.suit;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(paw.x + 0.1, paw.y + 2.2);
  ctx.lineTo(paw.x + 0.25, paw.y + 3.6);
  ctx.lineWidth = 4.4;
  ctx.lineCap = "butt";
  ctx.strokeStyle = C.cuff;
  ctx.stroke();
}

export function drawFigure(ctx: Ctx, pose: PoseSpec): void {
  ctx.save();
  ctx.rotate(pose.lean);
  ctx.scale(1 / Math.sqrt(pose.stretch), pose.stretch);
  if (pose.holdsRotor) drawRaisedArm(ctx, pose);
  drawTail(ctx, pose.tail);
  drawLeg(ctx, pose.farLeg, C.suitShade);
  drawLeg(ctx, pose.nearLeg, C.suit);
  drawTorso(ctx);
  drawTie(ctx, pose.tie);
  ctx.save();
  ctx.clip(TORSO);
  ellipsePath(ctx, 4, -3.6, 10, 3.2);
  ctx.fillStyle = "rgba(4, 10, 10, 0.5)";
  ctx.fill();
  ctx.restore();
  drawArm(ctx, pose.nearArm, pose.handInPocket);
  drawHead(ctx, pose);
  if (pose.holdsRotor) drawPaw(ctx, P(pose.hub.x, pose.hub.y + 8.6), 2.8);
  ctx.restore();
}

export interface EdgeLight {
  readonly dx: number;
  readonly dy: number;
  readonly color: string;
  readonly strength: number;
  readonly blend: "source-atop" | "multiply";
}

// Rim and form shadow from the silhouette itself: an offset copy of the alpha mask, tinted, kept inside the figure.
export function applyEdgeLight(target: Layer, scale: number, light: EdgeLight): void {
  const tmp = createLayer(target.width, target.height, scale);
  const t = tmp.ctx;
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.drawImage(target.canvas, 0, 0);
  t.globalCompositeOperation = "destination-out";
  t.drawImage(target.canvas, -light.dx * scale, -light.dy * scale);
  t.globalCompositeOperation = "source-in";
  t.fillStyle = light.color;
  t.fillRect(0, 0, tmp.canvas.width, tmp.canvas.height);
  const c = target.ctx;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = light.strength;
  c.globalCompositeOperation = light.blend;
  c.drawImage(tmp.canvas, 0, 0);
  c.restore();
}

export interface CeoSprite {
  readonly layer: Layer;
  readonly originX: number;
  readonly originY: number;
  readonly hub: Pt;
  readonly rotorTilt: number;
  readonly pose: PoseSpec;
}

const BOX = { x: -36, y: -52, w: 76, h: 90 } as const;

export interface SpriteLighting {
  readonly key: EdgeLight;
  readonly fill: EdgeLight;
  readonly core: EdgeLight;
}

export const DEFAULT_LIGHTING: SpriteLighting = {
  key: { dx: 0.85, dy: -0.4, color: LIGHT.rim, strength: 0.9, blend: "source-atop" },
  fill: { dx: -0.6, dy: 0.1, color: "#4aa58c", strength: 0.22, blend: "source-atop" },
  core: { dx: -2.8, dy: 1.6, color: "#b07a50", strength: 0.6, blend: "multiply" },
};

export function buildCeoSprite(name: PoseName, scale: number, lighting: SpriteLighting = DEFAULT_LIGHTING): CeoSprite {
  const pose = POSES[name];
  const layer = createLayer(BOX.w, BOX.h, scale);
  layer.ctx.translate(-BOX.x, -BOX.y);
  drawFigure(layer.ctx, pose);
  applyEdgeLight(layer, scale, lighting.core);
  applyEdgeLight(layer, scale, lighting.fill);
  applyEdgeLight(layer, scale, lighting.key);
  const stretched = P(pose.hub.x / Math.sqrt(pose.stretch), pose.hub.y * pose.stretch);
  return { layer, originX: -BOX.x, originY: -BOX.y, hub: rotate(stretched, pose.lean), rotorTilt: pose.lean, pose };
}

export interface CeoDraw {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly rotorAngle: number;
  readonly spin: number;
}

export function drawCeo(ctx: Ctx, sprite: CeoSprite, d: CeoDraw): void {
  const hub = P(d.x + sprite.hub.x * d.size, d.y + sprite.hub.y * d.size);
  const rotor: RotorSpec = { angle: d.rotorAngle, spin: d.spin, tilt: sprite.rotorTilt, flat: 0.2 };
  ctx.save();
  ctx.translate(hub.x, hub.y);
  ctx.scale(d.size, d.size);
  if (sprite.pose.holdsRotor) drawRotorGrip(ctx, P(0, 0), rotor);
  ctx.restore();
  ctx.drawImage(sprite.layer.canvas, d.x - sprite.originX * d.size, d.y - sprite.originY * d.size, sprite.layer.width * d.size, sprite.layer.height * d.size);
  if (!sprite.pose.holdsRotor) return;
  ctx.save();
  ctx.translate(hub.x, hub.y);
  ctx.scale(d.size, d.size);
  drawRotorTop(ctx, P(0, 0), rotor);
  ctx.restore();
}

export function ceoHub(sprite: CeoSprite, x: number, y: number, size = 1): Pt {
  return P(x + sprite.hub.x * size, y + sprite.hub.y * size);
}
