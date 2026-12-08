// Paints the world: the relay track round headquarters in parallax, the exchange zones, the
// runners and the baton. Art units (1080 x 1920); the caller scales by 1/3.

import {
  BRAND,
  CORAL,
  GOLD,
  INK,
  blinkAt,
  drawBaton,
  drawBatonLying,
  drawBatonSpin,
  drawEmployee,
  drawImpact,
  drawRelayZone,
  ellipse,
  groundShadow,
  inked,
  inkText,
  label,
  roundRect,
  type Ctx,
  type RelayLayout,
} from "@baton/art";
import type { CrowdMood } from "./render-crowd";
import { createRelayDecor, type RelayDecor } from "./render-decor";
import { heldLength } from "./render-rig";
import type { Actor, Loose, Stage } from "./render-stage";
import { FEET_Y, GROUND_Y, SCALE, legsOf, type Leg } from "./render-world";
import type { PassState } from "./rules";

const W = 1080;
const LAYOUT: RelayLayout = Object.freeze({ groundY: GROUND_Y });
const ZONE_NAMES: Readonly<Record<number, string>> = { 5: "TIGHT", 7: "MEDIUM", 10: "WIDE" };
const ZONE_TOP = GROUND_Y + 76;
const ZONE_DEPTH = 254;
const POST_TOP = 1180;
const BATON_LENGTH = heldLength(SCALE);

export interface SceneCache {
  scene: RelayDecor | null;
  ratio: number;
}

/** One relay decor per device pixel ratio: its layers are cached bitmaps at that density. */
export function relayScene(cache: SceneCache, ratio: number): RelayDecor {
  const r = Math.max(0.1, Math.round(ratio * 20) / 20);
  if (cache.scene === null || cache.ratio !== r) {
    cache.scene = createRelayDecor({ pixelRatio: r }, GROUND_Y);
    cache.ratio = r;
  }
  return cache.scene;
}

/** The exchange marker: a post on the far edge of the lane, so the line reaches baton height. */
function drawPost(ctx: Ctx, x: number, top: number, glow: number, t: number): void {
  const bottom = ZONE_TOP + 4;
  if (glow > 0) {
    const g = ctx.createLinearGradient(x - 60, 0, x + 60, 0);
    g.addColorStop(0, "rgba(177,255,206,0)");
    g.addColorStop(0.5, `rgba(177,255,206,${0.55 * glow})`);
    g.addColorStop(1, "rgba(177,255,206,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - 60, top - 30, 120, bottom - top + 280);
  }
  inked(ctx, roundRect(x - 10, top, 20, bottom - top, 9), BRAND.green, 7);
  ctx.fillStyle = GOLD.base;
  for (let y = top + 30; y < bottom - 20; y += 56) ctx.fillRect(x - 6, y, 12, 20);
  const wave = Math.sin(t * 5) * 6;
  const flag = new Path2D();
  flag.moveTo(x + 6, top + 6);
  flag.quadraticCurveTo(x + 50, top + 2 + wave, x + 96, top + 14);
  flag.lineTo(x + 96, top + 66);
  flag.quadraticCurveTo(x + 50, top + 56 + wave, x + 6, top + 62);
  flag.closePath();
  inked(ctx, flag, glow > 0.5 ? GOLD.base : BRAND.baton, 6);
  label(ctx, "PASS", x + 50, top + 46, { size: 24, color: INK, tracking: 2 });
  inked(ctx, ellipse(x, top - 4, 14, 14), GOLD.base, 6);
}

function drawZone(ctx: Ctx, leg: Leg, camera: number, active: boolean, glow: number, t: number): void {
  const line = leg.line - camera;
  const half = leg.halfWidth * leg.speed;
  if (line + half < -120 || line - half > W + 120) return;
  const zone = { x0: line - half, x1: line + half, lineX: line, label: ZONE_NAMES[leg.halfWidth] ?? "" };
  ctx.fillStyle = "rgba(47,174,108,0.42)";
  ctx.fillRect(zone.x0, ZONE_TOP, zone.x1 - zone.x0, ZONE_DEPTH);
  drawRelayZone(ctx, zone, LAYOUT);
  if (active && glow > 0) {
    ctx.fillStyle = `rgba(255,236,150,${0.45 * glow})`;
    ctx.fillRect(zone.x0, ZONE_TOP, zone.x1 - zone.x0, ZONE_DEPTH);
  }
  drawPost(ctx, line, POST_TOP, active ? glow : 0, t);
}

function drawActor(ctx: Ctx, a: Actor, camera: number, t: number): void {
  const f = a.figure;
  drawEmployee(ctx, {
    x: f.x - camera,
    y: f.y,
    scale: f.scale,
    look: f.look,
    pose: f.pose,
    blink: blinkAt(t, a.seed % 7),
    baton: a.holds,
  });
}

function drawLoose(ctx: Ctx, loose: Loose, camera: number): void {
  if (loose.kind === "slide") {
    drawBaton(ctx, { x: loose.x - camera, y: loose.y, angle: loose.angle, length: BATON_LENGTH, pivot: "center", line: 9 });
  } else if (loose.kind === "air") {
    groundShadow(ctx, loose.x - camera, FEET_Y + 4, 60, 10, 0.2);
    drawBatonSpin(ctx, { x: loose.x - camera, y: loose.y, angle: loose.angle, length: BATON_LENGTH, pivot: "center", spin: loose.spin, line: 9 });
  } else {
    ctx.save();
    ctx.translate(0, -loose.hop);
    drawBatonLying(ctx, { x: loose.x - camera, y: loose.y, length: BATON_LENGTH, facing: -1, line: 9 });
    ctx.restore();
  }
}

const CLONK_TICKS = 34;

/** The drop lands: dust kicks out on both sides and a comic CLONK pops above the baton. */
function drawClonk(ctx: Ctx, x: number, y: number, age: number): void {
  if (age < 0 || age >= CLONK_TICKS) return;
  const k = age / CLONK_TICKS;
  ctx.save();
  ctx.globalAlpha = 1 - k * k;
  for (const [dx, r] of [[-70, 26], [-40, 34], [40, 30], [76, 22], [0, 20]] as const) {
    const spread = 1 + k * 1.6;
    ctx.fillStyle = "rgba(255,236,222,0.9)";
    ctx.fill(ellipse(x + dx * spread, y - 10 - k * 30 - Math.abs(dx) * 0.1, r * (0.6 + k), r * (0.45 + k * 0.6)));
  }
  const pop = age < 4 ? 0.6 + 0.4 * (age / 4) * 1.2 : 1.1 - 0.1 * k;
  ctx.translate(x + 120, y - 190 - k * 40);
  ctx.rotate(-0.12);
  ctx.scale(pop, pop);
  inkText(ctx, { text: "CLONK!", x: 0, y: 0, size: 64, fill: CORAL.light, line: 12, drop: 5 });
  ctx.restore();
}

export interface SceneView {
  readonly state: PassState;
  readonly stage: Stage;
  /** Seconds, for idle motion. */
  readonly t: number;
  /** 0..1, the zone lights up while the baton is in it. */
  readonly zoneGlow: number;
  /** Comic impact star behind the hands on a handoff (world x, y, radius). */
  readonly impact: { readonly x: number; readonly y: number; readonly r: number } | null;
  readonly crowd: CrowdMood;
  /** A dropped baton just hit the track here: puffs of dust and a CLONK (world x, y, ticks since). */
  readonly clonk: { readonly x: number; readonly y: number; readonly age: number } | null;
  /** Paints behind the runners in world art units (the baton's speed trail). */
  readonly behind?: (ctx: CanvasRenderingContext2D, camera: number) => void;
}

/** Everything behind the HUD. Art units. */
export function drawWorld(ctx: CanvasRenderingContext2D, scene: RelayDecor, v: SceneView): void {
  const { stage } = v;
  const cam = stage.camera;
  scene.drawBack(ctx, cam, v.t, v.crowd);
  const legs = legsOf(v.state);
  for (let i = Math.max(0, stage.moment.leg - 1); i <= Math.min(legs.length - 1, stage.moment.leg + 1); i++) {
    const leg = legs[i];
    if (leg) drawZone(ctx, leg, cam, i === stage.moment.leg && stage.moment.phase !== "after", v.zoneGlow, v.t);
  }
  for (const a of stage.actors) groundShadow(ctx, a.figure.x - cam, FEET_Y + 2, 78 * SCALE * 0.8, 14, 0.22);
  if (v.impact) drawImpact(ctx, v.impact.x - cam, v.impact.y, v.impact.r);
  v.behind?.(ctx, cam);
  for (const a of stage.actors) drawActor(ctx, a, cam, v.t);
  if (stage.loose) drawLoose(ctx, stage.loose, cam);
  if (v.clonk) drawClonk(ctx, v.clonk.x - cam, v.clonk.y, v.clonk.age);
  scene.drawFront(ctx, cam);
}
