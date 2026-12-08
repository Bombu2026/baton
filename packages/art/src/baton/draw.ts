// One reference drawing of the baton, and every view derived from it: held, thrown and
// spinning, rotor, lying on the floor. Small sizes switch to a simplified drawing that
// keeps the three signs: the white shaft, the mint sleeve, the side handle.

import { INK, SHAFT, SLEEVE } from "../palette";
import { clamp, type Vec } from "../geom";
import { capsule, ellipse, roundRect, screenScale, toon, type Ctx, type Tone } from "../kit";
import { batonGeometry, batonLocal, SIMPLE_BELOW, type BatonGeometry, type BatonPlacement } from "./geometry";

/** World light falls from the top left: shadows go toward this direction. */
const SHADOW: Vec = [0.55, 0.83];

export interface BatonStyle {
  /** 0 = matte, 1 = full gloss streaks. */
  readonly gloss?: number;
  readonly detail?: "auto" | "full" | "simple";
  /** Outer ink width in local units. Defaults to a width that reads at the drawn size. */
  readonly line?: number;
  readonly alpha?: number;
}

export type BatonOptions = BatonPlacement & BatonStyle;

/** Shadow direction expressed in the baton's local frame. */
function localShadow(angle: number, flip: boolean): Vec {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x = SHADOW[0] * c + SHADOW[1] * s;
  const y = -SHADOW[0] * s + SHADOW[1] * c;
  return [x, flip ? -y : y];
}

/** Tone for a cylinder whose axis is the local x axis (`across` = y) or y axis (`across` = x). */
function cylinderTone(ramp: Tone["ramp"], radius: number, sh: Vec, across: "x" | "y"): Tone {
  const k = radius * 0.62;
  const dx = across === "y" ? sh[0] * 0.25 : sh[0];
  const dy = across === "y" ? sh[1] : sh[1] * 0.25;
  const n = Math.hypot(dx, dy) || 1;
  const ux = dx / n;
  const uy = dy / n;
  return {
    ramp,
    shade: [ux * k, uy * k],
    deep: [ux * k * 0.32, uy * k * 0.32],
    light: [ux * k * 0.5, uy * k * 0.5],
  };
}

interface BatonPaths {
  readonly white: Path2D;
  readonly tipFace: Path2D;
  readonly lip: Path2D;
  readonly fitting: Path2D;
  readonly lower: Path2D;
  readonly cap: Path2D;
  readonly boss: Path2D;
  readonly stem: Path2D;
  readonly ribs: readonly Path2D[];
  readonly neck: Path2D;
  readonly knob: Path2D;
}

const pathCache = new Map<number, BatonPaths>();

function buildPaths(g: BatonGeometry): BatonPaths {
  const { r, rw, tip, junction, fitEnd, flare, butt, handleX: hx, handleR: hr } = g;
  const L = g.length;
  const white = new Path2D();
  const tipR = rw * 0.42;
  white.moveTo(junction + 1, -rw);
  white.lineTo(tip + tipR, -rw);
  white.quadraticCurveTo(tip, -rw, tip, -rw + tipR);
  white.lineTo(tip, rw - tipR);
  white.quadraticCurveTo(tip, rw, tip + tipR, rw);
  white.lineTo(junction + 1, rw);
  white.closePath();

  const lowerR = r * 0.95;
  const capR = r * 1.13;
  const cap = new Path2D();
  cap.moveTo(flare, -lowerR);
  cap.quadraticCurveTo(flare + L * 0.018, -lowerR, butt - L * 0.012, -capR);
  cap.quadraticCurveTo(butt, -capR, butt, -capR + L * 0.012);
  cap.lineTo(butt, capR - L * 0.012);
  cap.quadraticCurveTo(butt, capR, butt - L * 0.012, capR);
  cap.quadraticCurveTo(flare + L * 0.018, lowerR, flare, lowerR);
  cap.closePath();

  const stemTop = -(g.reach - g.knobLen);
  const boss = new Path2D();
  boss.moveTo(hx - g.bossR, 0);
  boss.lineTo(hx - g.bossR, -r * 0.9);
  boss.quadraticCurveTo(hx - hr, -r * 1.05, hx - hr, -r - L * 0.03);
  boss.lineTo(hx + hr, -r - L * 0.03);
  boss.quadraticCurveTo(hx + hr, -r * 1.05, hx + g.bossR, -r * 0.9);
  boss.lineTo(hx + g.bossR, 0);
  boss.closePath();

  const neckH = L * 0.016;
  const knob = new Path2D();
  const kTop = -g.reach;
  const kBot = stemTop;
  knob.moveTo(hx - hr * 1.05, kBot);
  knob.quadraticCurveTo(hx - g.knobR, kBot, hx - g.knobR, kBot - g.knobLen * 0.45);
  knob.quadraticCurveTo(hx - g.knobR, kTop, hx, kTop);
  knob.quadraticCurveTo(hx + g.knobR, kTop, hx + g.knobR, kBot - g.knobLen * 0.45);
  knob.quadraticCurveTo(hx + g.knobR, kBot, hx + hr * 1.05, kBot);
  knob.closePath();

  return {
    white,
    tipFace: ellipse(tip + L * 0.011, 0, L * 0.009, rw * 0.82),
    lip: roundRect(junction - L * 0.004, -r * 1.03, L * 0.016, r * 2.06, L * 0.004),
    fitting: roundRect(junction, -r, fitEnd - junction, r * 2, L * 0.006),
    lower: roundRect(fitEnd - 1, -lowerR, flare - fitEnd + 2, lowerR * 2, 0),
    cap,
    boss,
    stem: roundRect(hx - hr, stemTop, hr * 2, -stemTop - r * 0.5, hr * 0.3),
    ribs: g.ribs.map((y) => roundRect(hx - g.ribR, y - g.ribW / 2, g.ribR * 2, g.ribW, g.ribW / 2)),
    neck: roundRect(hx - hr * 1.12, stemTop - neckH * 0.2, hr * 2.24, neckH, neckH / 2),
    knob,
  };
}

function pathsFor(g: BatonGeometry): BatonPaths {
  const key = Math.round(g.length * 100);
  let p = pathCache.get(key);
  if (!p) {
    if (pathCache.size > 48) pathCache.clear();
    p = buildPaths(g);
    pathCache.set(key, p);
  }
  return p;
}

const defaultLine = (length: number): number => clamp(length * 0.05, 1.2, 12);

function silhouette(ctx: Ctx, paths: readonly Path2D[], line: number): void {
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = line;
  ctx.lineJoin = "round";
  for (const p of paths) {
    ctx.fill(p);
    ctx.stroke(p);
  }
}

function innerStroke(ctx: Ctx, p: Path2D, w: number): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = w;
  ctx.stroke(p);
}

/** Side handle only, in the local frame: boss, ribbed stem, knob. */
function paintHandle(ctx: Ctx, g: BatonGeometry, p: BatonPaths, sh: Vec, gloss: number, inner: number): void {
  const across = cylinderTone(SLEEVE, g.handleR, sh, "x");
  toon(ctx, p.stem, across);
  for (const rib of p.ribs) {
    toon(ctx, rib, cylinderTone(SLEEVE, g.ribR, sh, "x"));
    ctx.strokeStyle = SLEEVE.deep;
    ctx.lineWidth = inner * 0.5;
    ctx.stroke(rib);
  }
  toon(ctx, p.neck, cylinderTone(SLEEVE, g.handleR * 1.1, sh, "x"));
  innerStroke(ctx, p.neck, inner * 0.55);
  toon(ctx, p.knob, { ...cylinderTone(SLEEVE, g.knobR, sh, "x"), light: [sh[0] * g.knobR * 0.35, sh[1] * g.knobR * 0.35] });
  innerStroke(ctx, p.knob, inner * 0.7);
  if (gloss > 0) {
    ctx.globalAlpha = 0.75 * gloss;
    ctx.fillStyle = SLEEVE.light;
    const side = sh[0] > 0 ? -1 : 1;
    ctx.fill(ellipse(g.handleX + side * g.knobR * 0.45, -g.reach + g.knobLen * 0.42, g.knobR * 0.16, g.knobLen * 0.24));
    ctx.globalAlpha = 1;
  }
  toon(ctx, p.boss, cylinderTone(SLEEVE, g.bossR, sh, "x"));
}

/** Shaft only, in the local frame: white tube, mint T-fitting, lower tube, flared cap. */
function paintShaft(ctx: Ctx, g: BatonGeometry, p: BatonPaths, sh: Vec, gloss: number, inner: number): void {
  const L = g.length;
  toon(ctx, p.white, cylinderTone(SHAFT, g.rw, sh, "y"));
  ctx.fillStyle = SHAFT.shade;
  ctx.fill(p.tipFace);
  const lit = sh[1] >= 0 ? -1 : 1;
  if (gloss > 0) {
    ctx.save();
    ctx.globalAlpha = gloss;
    ctx.fillStyle = "#ffffff";
    ctx.fill(capsule(g.tip + L * 0.07, lit * g.rw * 0.42, g.junction - L * 0.07, lit * g.rw * 0.42, g.rw * 0.16, g.rw * 0.1));
    ctx.fill(ellipse(g.tip + L * 0.035, lit * g.rw * 0.42, L * 0.012, g.rw * 0.13));
    ctx.restore();
  }
  toon(ctx, p.lower, cylinderTone(SLEEVE, g.r * 0.95, sh, "y"));
  toon(ctx, p.cap, cylinderTone(SLEEVE, g.r * 1.1, sh, "y"));
  innerStroke(ctx, p.cap, inner * 0.8);
  toon(ctx, p.fitting, cylinderTone(SLEEVE, g.r, sh, "y"));
  innerStroke(ctx, p.fitting, inner * 0.8);
  toon(ctx, p.lip, cylinderTone(SLEEVE, g.r, sh, "y"));
  ctx.fillStyle = SLEEVE.light;
  ctx.fillRect(g.junction - L * 0.002, -g.r * 0.92, L * 0.006, g.r * 1.84);
  innerStroke(ctx, p.lip, inner * 0.55);
  if (gloss > 0) {
    ctx.save();
    ctx.globalAlpha = 0.85 * gloss;
    ctx.fillStyle = SLEEVE.light;
    ctx.fill(capsule(g.junction + L * 0.03, lit * g.r * 0.45, g.fitEnd - L * 0.03, lit * g.r * 0.45, g.r * 0.13));
    ctx.fill(capsule(g.fitEnd + L * 0.03, lit * g.r * 0.45, g.flare - L * 0.02, lit * g.r * 0.45, g.r * 0.1));
    ctx.restore();
  }
}

function paintFull(ctx: Ctx, g: BatonGeometry, sh: Vec, gloss: number, line: number, parts: "all" | "shaft" | "handle"): void {
  const p = pathsFor(g);
  const inner = line * 0.42;
  const handle = [p.boss, p.stem, ...p.ribs, p.neck, p.knob];
  const shaft = [p.white, p.fitting, p.lower, p.cap];
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (parts !== "shaft") {
    silhouette(ctx, handle, line);
    paintHandle(ctx, g, p, sh, gloss, inner);
  }
  if (parts !== "handle") {
    silhouette(ctx, shaft, line);
    paintShaft(ctx, g, p, sh, gloss, inner);
  }
  ctx.restore();
}

/** Simplified baton for small sizes: three flat blocks, one shadow tone, a knob. */
function paintSimple(ctx: Ctx, g: BatonGeometry, sh: Vec, line: number, parts: "all" | "shaft" | "handle"): void {
  const L = g.length;
  const r = L * 0.075;
  const hr = L * 0.05;
  const hx = g.handleX + L * 0.01;
  const reach = r + L * 0.27;
  const white = roundRect(g.tip, -r, g.junction - g.tip + 1, r * 2, r * 0.7);
  const sleeve = roundRect(g.junction, -r, g.butt - g.junction, r * 2, r * 0.35);
  const stem = roundRect(hx - hr, -reach + L * 0.03, hr * 2, reach - L * 0.03, hr * 0.4);
  const knob = roundRect(hx - hr * 1.45, -reach - L * 0.01, hr * 2.9, L * 0.065, L * 0.025);
  const flat = (ramp: Tone["ramp"], k: number, across: "x" | "y"): Tone => {
    const t = cylinderTone(ramp, k, sh, across);
    return { ramp, shade: t.shade };
  };
  ctx.save();
  ctx.lineJoin = "round";
  if (parts !== "shaft") {
    silhouette(ctx, [stem, knob], line);
    toon(ctx, stem, flat(SLEEVE, hr, "x"));
    toon(ctx, knob, flat(SLEEVE, g.knobR, "x"));
  }
  if (parts !== "handle") {
    silhouette(ctx, [white, sleeve], line);
    toon(ctx, white, flat(SHAFT, r, "y"));
    toon(ctx, sleeve, flat(SLEEVE, r, "y"));
    ctx.fillStyle = INK;
    ctx.fillRect(g.junction - line * 0.25, -r, line * 0.5, r * 2);
  }
  ctx.restore();
}

function useSimple(ctx: Ctx, length: number, detail: BatonStyle["detail"]): boolean {
  if (detail === "full") return false;
  if (detail === "simple") return true;
  return length * screenScale(ctx) < SIMPLE_BELOW;
}

function placed(ctx: Ctx, o: BatonOptions, g: BatonGeometry, paint: (sh: Vec) => void): void {
  const angle = o.angle ?? 0;
  const flip = o.flip ?? false;
  const [px, py] = batonLocal(o.pivot ?? "center", g);
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(angle);
  if (flip) ctx.scale(1, -1);
  ctx.translate(-px, -py);
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  paint(localShadow(angle, flip));
  ctx.restore();
}

/**
 * The reference baton. Every other view calls this or its parts.
 * (x, y) is where the `pivot` point sits; `angle` turns the shaft (0 = white tip to the left).
 */
export function drawBaton(ctx: Ctx, o: BatonOptions): void {
  const g = batonGeometry(o.length);
  const line = o.line ?? defaultLine(o.length);
  const simple = useSimple(ctx, o.length, o.detail);
  placed(ctx, o, g, (sh) => (simple ? paintSimple(ctx, g, sh, line, "all") : paintFull(ctx, g, sh, o.gloss ?? 1, line, "all")));
}

/** Only the side handle, placed like a full baton. Characters draw it behind their paws. */
export function drawBatonHandle(ctx: Ctx, o: BatonOptions): void {
  const g = batonGeometry(o.length);
  const line = o.line ?? defaultLine(o.length);
  const simple = useSimple(ctx, o.length, o.detail);
  placed(ctx, o, g, (sh) => (simple ? paintSimple(ctx, g, sh, line, "handle") : paintFull(ctx, g, sh, o.gloss ?? 1, line, "handle")));
}

/** Only the shaft (white tube and mint sleeve), placed like a full baton. */
export function drawBatonShaft(ctx: Ctx, o: BatonOptions): void {
  const g = batonGeometry(o.length);
  const line = o.line ?? defaultLine(o.length);
  const simple = useSimple(ctx, o.length, o.detail);
  placed(ctx, o, g, (sh) => (simple ? paintSimple(ctx, g, sh, line, "shaft") : paintFull(ctx, g, sh, o.gloss ?? 1, line, "shaft")));
}

export { batonGeometry };
