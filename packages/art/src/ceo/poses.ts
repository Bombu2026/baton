// CEO poses as data. Each pose is a function of time t (seconds) for its idle motion.
// Arms keep one length in every pose: the raised rotor arm is as long as the others.

import { clamp, lerp, lerpAngle, lerpLimb, lerpVec, reach, type Limb, type Vec } from "../geom";
import { batonPoint, type BatonPoint } from "../baton";
import type { CeoExpression } from "./face";

export type CeoPoseName = "idle" | "fly" | "boost" | "crash" | "run" | "throw" | "wait" | "cheer" | "sad" | "point";
export const CEO_POSES: readonly CeoPoseName[] = ["idle", "fly", "boost", "crash", "run", "throw", "wait", "cheer", "sad", "point"];

export type ArmLayer = "behind" | "front" | "top";
export type PawShape = "paw" | "grip" | "point" | "open";

export interface CeoBaton {
  /** "static": drawn as is; "rotor": spun flat above the head by its handle; "spin": tumbling. */
  readonly view: "static" | "rotor" | "spin";
  /** Position of the `pivot` point (the rotor hub for "rotor"). */
  readonly x: number;
  readonly y: number;
  /** Shaft angle, or the spin angle for "rotor". */
  readonly angle: number;
  readonly length: number;
  readonly pivot: BatonPoint;
  /** Handle on the other side of the shaft. */
  readonly flip: boolean;
  /** "behind" the body, on the "chest" under the arms, or "over" everything. */
  readonly layer: "behind" | "chest" | "over";
  readonly spin: number;
  readonly blur: number;
}

export interface CeoPose {
  readonly tilt: number;
  readonly squash: Vec;
  /** Vertical offset of the whole figure (negative is up). */
  readonly lift: number;
  readonly headAt: Vec;
  readonly headTilt: number;
  readonly nearArm: Limb;
  readonly farArm: Limb;
  readonly nearPaw: PawShape;
  readonly farPaw: PawShape;
  readonly nearLayer: ArmLayer;
  readonly farLayer: ArmLayer;
  readonly nearLeg: number;
  readonly farLeg: number;
  /** Ear rotation: negative folds them back. */
  readonly ears: number;
  readonly tail: number;
  readonly tieAngle: number;
  readonly tieWave: number;
  readonly watch: boolean;
  readonly baton: CeoBaton | null;
  readonly expression: CeoExpression;
}

export const UPPER_ARM = 40;
export const FOREARM = 38;
/** From the wrist to the centre of the paw. */
export const PAW_REACH = 20;
export const NEAR_SHOULDER: Vec = [-30, -32];
export const FAR_SHOULDER: Vec = [26, -34];
export const BATON_LENGTH = 196;
export const ROTOR_LENGTH = 232;

/** Arm whose paw centre lands on `paw`. The elbow bends to `side`. */
export function armTo(shoulder: Vec, paw: Vec, side: number): Limb {
  const l = reach(shoulder, paw, UPPER_ARM, FOREARM + PAW_REACH, side);
  return { ...l, l2: FOREARM };
}

export function armAt(shoulder: Vec, a1: number, a2: number): Limb {
  return { from: shoulder, a1, a2, l1: UPPER_ARM, l2: FOREARM };
}

/** Where the paw of a limb sits. */
export function pawOf(l: Limb): Vec {
  const ex = l.from[0] + Math.cos(l.a1) * l.l1;
  const ey = l.from[1] + Math.sin(l.a1) * l.l1;
  return [ex + Math.cos(l.a2) * (l.l2 + PAW_REACH), ey + Math.sin(l.a2) * (l.l2 + PAW_REACH)];
}

const held = (x: number, y: number, angle: number, pivot: BatonPoint, layer: CeoBaton["layer"], length = BATON_LENGTH, flip = false): CeoBaton => ({
  view: "static",
  x,
  y,
  angle,
  length,
  pivot,
  flip,
  layer,
  spin: 0,
  blur: 0,
});

/** Baton across the chest like the brand photos: white tip up and back, handle out to the front. */
function chestHold(t: number, bob: number): Pick<CeoPose, "baton" | "nearArm" | "farArm" | "nearPaw" | "farPaw" | "nearLayer" | "farLayer"> {
  const angle = 0.8 + Math.sin(t * 2) * 0.02;
  const b = held(-2, -8 + bob, angle, "junction", "chest");
  const upper = batonPoint("junction", { ...b, pivot: "junction" });
  const lower = batonPoint("butt", { ...b, pivot: "junction" });
  return {
    baton: b,
    nearArm: armTo(NEAR_SHOULDER, [upper[0] + 6, upper[1] + 8], 1),
    farArm: armTo(FAR_SHOULDER, [lower[0] - 34, lower[1] - 32], -1),
    nearPaw: "grip",
    farPaw: "grip",
    nearLayer: "front",
    farLayer: "front",
  };
}

const BASE: Omit<CeoPose, "nearArm" | "farArm"> = {
  tilt: 0,
  squash: [1, 1],
  lift: 0,
  headAt: [10, -100],
  headTilt: -0.04,
  nearPaw: "paw",
  farPaw: "paw",
  nearLayer: "behind",
  farLayer: "behind",
  nearLeg: Math.PI / 2 + 0.08,
  farLeg: Math.PI / 2 - 0.1,
  ears: 0,
  tail: 0,
  tieAngle: Math.PI / 2 + 0.08,
  tieWave: 0,
  watch: false,
  baton: null,
  expression: "neutral",
};

function idle(t: number): CeoPose {
  const breath = Math.sin(t * 2.2);
  return {
    ...BASE,
    ...chestHold(t, breath * 0.6),
    squash: [1 - breath * 0.008, 1 + breath * 0.012],
    lift: -breath * 1.2,
    headTilt: -0.04 + breath * 0.015,
    tail: Math.sin(t * 3) * 0.06,
    tieWave: t * 2,
  };
}

function fly(t: number): CeoPose {
  const nearArm = armTo(NEAR_SHOULDER, [-70, -116], -1);
  const paw = pawOf(nearArm);
  return {
    ...BASE,
    tilt: 0.1,
    headAt: [10, -98],
    headTilt: -0.05,
    farArm: armAt(FAR_SHOULDER, 0.32, -0.1),
    nearArm,
    nearPaw: "grip",
    farPaw: "open",
    nearLayer: "behind",
    nearLeg: 2.1 + Math.sin(t * 9) * 0.12,
    farLeg: 2.42 + Math.sin(t * 9 + 1.6) * 0.12,
    ears: -0.3,
    tail: -0.1,
    tieAngle: Math.PI - 0.42,
    tieWave: t * 14,
    baton: { view: "rotor", x: paw[0], y: paw[1] - 52, angle: 0.4 + t * 40, length: ROTOR_LENGTH, pivot: "hub", flip: false, layer: "behind", spin: 40, blur: 1 },
    expression: "delighted",
  };
}

function boost(t: number): CeoPose {
  const nearArm = armTo(NEAR_SHOULDER, [-64, -124], -1);
  const paw = pawOf(nearArm);
  return {
    ...fly(t),
    tilt: -0.04,
    squash: [0.9, 1.14],
    headAt: [8, -100],
    headTilt: -0.12,
    nearArm,
    farArm: armTo(FAR_SHOULDER, [paw[0] + 4, paw[1] + 20], -1),
    farPaw: "grip",
    farLayer: "behind",
    nearLeg: 0.8,
    farLeg: 1.1,
    ears: -0.48,
    tieAngle: Math.PI / 2 + 0.5,
    tieWave: t * 18,
    baton: { view: "rotor", x: paw[0], y: paw[1] - 52, angle: 2.6 + t * 50, length: ROTOR_LENGTH, pivot: "hub", flip: false, layer: "behind", spin: 50, blur: 1 },
    expression: "focused",
  };
}

function crash(t: number): CeoPose {
  return {
    ...BASE,
    tilt: -0.24,
    squash: [0.84, 1.1],
    headAt: [14, -98],
    headTilt: -0.22,
    farArm: armAt(FAR_SHOULDER, -2.1, -2.6),
    nearArm: armAt([-28, -30], Math.PI - 0.35, Math.PI + 0.55),
    nearPaw: "open",
    farPaw: "open",
    nearLayer: "front",
    nearLeg: 2.45,
    farLeg: 2.8,
    ears: 0.45,
    tail: 0.25,
    tieAngle: -Math.PI / 2 - 0.7,
    tieWave: 2,
    baton: { ...held(-84, -246, 2.5 + t * 9, "center", "over"), view: "spin", spin: 12 },
    expression: "dizzy",
  };
}

const RUN_PERIOD = 0.42;

function run(t: number): CeoPose {
  const ph = (t / RUN_PERIOD) * Math.PI * 2;
  const s = Math.sin(ph);
  const bounce = Math.abs(Math.cos(ph));
  const nearArm = armAt(NEAR_SHOULDER, Math.PI / 2 + s * 0.9, Math.PI / 2 + s * 0.9 - 1.5);
  const paw = pawOf(nearArm);
  return {
    ...BASE,
    tilt: 0.16,
    squash: [1 + bounce * 0.03, 1 - bounce * 0.04],
    lift: -bounce * 9,
    headAt: [12, -99],
    headTilt: 0.02,
    nearArm,
    farArm: armAt(FAR_SHOULDER, Math.PI / 2 - s * 0.9, Math.PI / 2 - s * 0.9 - 1.5),
    nearPaw: "grip",
    farPaw: "paw",
    nearLayer: "front",
    nearLeg: Math.PI / 2 - s * 0.85,
    farLeg: Math.PI / 2 + s * 0.85,
    ears: -0.22,
    tail: -0.15 + s * 0.1,
    tieAngle: Math.PI - 0.6 + s * 0.15,
    tieWave: t * 16,
    baton: held(paw[0], paw[1], 2.5 + s * 0.35, "sleeve", "chest", 160, true),
    expression: "focused",
  };
}

/** t in seconds from the start of the throw: wind-up until 0.35, whip until 0.5, then follow-through. */
function throwPose(t: number): CeoPose {
  const wind = clamp(t / 0.35, 0, 1);
  const whip = clamp((t - 0.35) / 0.15, 0, 1);
  const a1 = lerp(lerp(Math.PI / 2 + 0.4, -Math.PI / 2 - 0.9, wind), 0.1, whip);
  const a2 = lerp(lerp(Math.PI / 2 - 0.4, -Math.PI / 2 - 1.8, wind), -0.05, whip);
  const nearArm = armAt(NEAR_SHOULDER, a1, a2);
  const paw = pawOf(nearArm);
  const tilt = lerp(lerp(0, -0.14, wind), 0.2, whip);
  return {
    ...BASE,
    tilt,
    squash: [1 + whip * 0.04, 1 - whip * 0.03],
    headTilt: lerp(-0.1, 0.06, whip),
    nearArm,
    farArm: armAt(FAR_SHOULDER, lerp(0.2, 1.4, whip), lerp(-0.2, 1.6, whip)),
    nearPaw: whip < 0.6 ? "grip" : "open",
    farPaw: whip < 0.5 ? "point" : "paw",
    nearLayer: wind > 0.4 && whip < 0.5 ? "behind" : "front",
    nearLeg: lerp(Math.PI / 2 + 0.3, Math.PI / 2 - 0.3, whip),
    farLeg: lerp(Math.PI / 2 - 0.35, Math.PI / 2 + 0.2, whip),
    ears: lerp(0, -0.25, whip),
    tieAngle: lerp(Math.PI / 2 - 0.3, Math.PI / 2 + 0.7, whip),
    tieWave: t * 10,
    baton: whip < 0.6 ? held(paw[0], paw[1], a2 - Math.PI / 2 - 0.5, "sleeve", "behind") : null,
    expression: whip < 0.5 ? "focused" : "delighted",
  };
}

function wait(t: number): CeoPose {
  const tap = Math.max(0, Math.sin(t * 7));
  const glance = Math.sin(t * 0.9) > 0.3;
  const hipPaw: Vec = [50, 18];
  const nearArm = armTo(NEAR_SHOULDER, [-66, 4], -1);
  const paw = pawOf(nearArm);
  return {
    ...BASE,
    squash: [1, 1 + Math.sin(t * 1.4) * 0.01],
    headTilt: glance ? 0.16 : -0.02,
    nearArm,
    farArm: armTo(FAR_SHOULDER, hipPaw, -1),
    nearPaw: "grip",
    farPaw: "paw",
    nearLayer: "front",
    farLayer: "behind",
    nearLeg: Math.PI / 2 - tap * 0.28,
    farLeg: Math.PI / 2 + 0.06,
    tail: Math.sin(t * 2) * 0.05,
    baton: held(paw[0], paw[1], -Math.PI / 2 + 0.1, "grip", "behind", 150, true),
    expression: glance ? "focused" : "neutral",
  };
}

function cheer(t: number): CeoPose {
  const hop = Math.abs(Math.sin(t * 5.5));
  const nearArm = armTo(NEAR_SHOULDER, [-80, -108], -1);
  const paw = pawOf(nearArm);
  return {
    ...BASE,
    squash: [1 - hop * 0.05 + (1 - hop) * 0.04, 1 + hop * 0.07 - (1 - hop) * 0.05],
    lift: -hop * 26,
    headTilt: -0.12,
    nearArm,
    farArm: armTo(FAR_SHOULDER, [88, -46 - hop * 8], 1),
    nearPaw: "grip",
    farPaw: "grip",
    nearLayer: "behind",
    farLayer: "front",
    nearLeg: Math.PI / 2 + 0.35 * hop,
    farLeg: Math.PI / 2 - 0.4 * hop,
    ears: 0.08,
    tail: Math.sin(t * 16) * 0.22,
    tieAngle: Math.PI / 2 + 0.3,
    tieWave: t * 8,
    baton: held(paw[0], paw[1], 1.05, "sleeve", "behind"),
    expression: "delighted",
  };
}

function sad(t: number): CeoPose {
  const sigh = Math.sin(t * 1.3);
  const nearArm = armTo(NEAR_SHOULDER, [-64, 14], -1);
  const paw = pawOf(nearArm);
  return {
    ...BASE,
    tilt: 0.04,
    squash: [1.04, 0.95 + sigh * 0.01],
    lift: 4,
    headAt: [12, -90],
    headTilt: 0.26 + sigh * 0.02,
    nearArm,
    farArm: armAt(FAR_SHOULDER, Math.PI / 2 - 0.08, Math.PI / 2 - 0.02),
    nearPaw: "grip",
    farPaw: "paw",
    nearLayer: "front",
    farLayer: "behind",
    nearLeg: Math.PI / 2 + 0.12,
    farLeg: Math.PI / 2 - 0.05,
    ears: -0.62,
    tail: 0.7,
    tieAngle: Math.PI / 2 + 0.02,
    baton: held(paw[0], paw[1], -Math.PI / 2 + 0.62, "grip", "behind", 150, true),
    expression: "vexed",
  };
}

function point(t: number): CeoPose {
  const nearArm = armTo(NEAR_SHOULDER, [-2, -4], 1);
  const paw = pawOf(nearArm);
  return {
    ...BASE,
    tilt: 0.03,
    headTilt: -0.02,
    nearArm,
    farArm: armAt(FAR_SHOULDER, -0.18 + Math.sin(t * 3) * 0.03, -0.22),
    nearPaw: "grip",
    farPaw: "point",
    nearLayer: "front",
    farLayer: "front",
    nearLeg: Math.PI / 2 + 0.22,
    farLeg: Math.PI / 2 - 0.2,
    tail: Math.sin(t * 4) * 0.08,
    baton: held(paw[0], paw[1], 1.12, "sleeve", "chest"),
    expression: "focused",
  };
}

const POSES: Readonly<Record<CeoPoseName, (t: number) => CeoPose>> = {
  idle,
  fly,
  boost,
  crash,
  run,
  throw: throwPose,
  wait,
  cheer,
  sad,
  point,
};

export function ceoPose(name: CeoPoseName, t = 0): CeoPose {
  return POSES[name](t);
}

function lerpBaton(a: CeoBaton | null, b: CeoBaton | null, k: number): CeoBaton | null {
  if (!a || !b || a.view !== b.view || a.pivot !== b.pivot) return k < 0.5 ? a : b;
  return {
    ...(k < 0.5 ? a : b),
    x: lerp(a.x, b.x, k),
    y: lerp(a.y, b.y, k),
    angle: lerpAngle(a.angle, b.angle, k),
    length: lerp(a.length, b.length, k),
    blur: lerp(a.blur, b.blur, k),
  };
}

/** Blend two poses. Numbers interpolate, shapes and layers switch halfway. */
export function lerpCeoPose(a: CeoPose, b: CeoPose, k: number): CeoPose {
  const t = clamp(k, 0, 1);
  const pick = <T>(x: T, y: T): T => (t < 0.5 ? x : y);
  return {
    tilt: lerp(a.tilt, b.tilt, t),
    squash: lerpVec(a.squash, b.squash, t),
    lift: lerp(a.lift, b.lift, t),
    headAt: lerpVec(a.headAt, b.headAt, t),
    headTilt: lerp(a.headTilt, b.headTilt, t),
    nearArm: lerpLimb(a.nearArm, b.nearArm, t),
    farArm: lerpLimb(a.farArm, b.farArm, t),
    nearPaw: pick(a.nearPaw, b.nearPaw),
    farPaw: pick(a.farPaw, b.farPaw),
    nearLayer: pick(a.nearLayer, b.nearLayer),
    farLayer: pick(a.farLayer, b.farLayer),
    nearLeg: lerpAngle(a.nearLeg, b.nearLeg, t),
    farLeg: lerpAngle(a.farLeg, b.farLeg, t),
    ears: lerp(a.ears, b.ears, t),
    tail: lerp(a.tail, b.tail, t),
    tieAngle: lerpAngle(a.tieAngle, b.tieAngle, t),
    tieWave: lerp(a.tieWave, b.tieWave, t),
    watch: pick(a.watch, b.watch),
    baton: lerpBaton(a.baton, b.baton, t),
    expression: pick(a.expression, b.expression),
  };
}
