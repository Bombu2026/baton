// CEO sheet: the ten poses, the expressions, blending, blink and squash.

import { groundShadow } from "../src/kit";
import { CEO_POSES, ceoPose, drawCeo, drawDizzyStars, drawImpact, lerpCeoPose, type CeoExpression } from "../src/ceo";
import { caption, divider, paper, title, type Sheet } from "./sheet-kit";

const W = 2400;
const H = 2500;
const T = 0.37;

const LABELS: Record<string, string> = {
  idle: "IDLE",
  fly: "FLY",
  boost: "BOOST",
  crash: "CRASH",
  run: "RUN",
  throw: "THROW",
  wait: "WAIT",
  cheer: "CHEER",
  sad: "LET DOWN",
  point: "POINT",
};

function poses(ctx: CanvasRenderingContext2D): void {
  CEO_POSES.forEach((name, i) => {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const x = 240 + col * 480;
    const ground = 720 + row * 620;
    const t = name === "throw" ? 0.3 : T;
    groundShadow(ctx, x, ground, 120, 18, 0.16);
    const pose = ceoPose(name, t);
    drawCeo(ctx, { x, y: ground - 112 * 1.05 + pose.lift * 0, scale: 1.05, pose });
    if (name === "crash") drawDizzyStars(ctx, x + 20, ground - 340, 0.6, 0.9);
    if (name === "crash") drawImpact(ctx, x + 165, ground - 250, 46);
    caption(ctx, LABELS[name] ?? name, x, ground + 64, 30);
  });
}

function expressions(ctx: CanvasRenderingContext2D, y: number): void {
  const list: CeoExpression[] = ["neutral", "focused", "delighted", "surprised", "vexed", "dizzy"];
  list.forEach((expression, i) => {
    const x = 210 + i * 380;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 190, y - 230, 380, 330);
    ctx.clip();
    drawCeo(ctx, { x: x - 10, y: y + 120, scale: 1.25, pose: ceoPose("idle", 0), expression });
    ctx.restore();
    caption(ctx, expression.toUpperCase(), x, y + 150, 28);
  });
}

function blends(ctx: CanvasRenderingContext2D, y: number): void {
  const a = ceoPose("idle", 0);
  const b = ceoPose("cheer", 0.29);
  [0, 0.25, 0.5, 0.75, 1].forEach((k, i) => {
    const x = 190 + i * 300;
    groundShadow(ctx, x, y + 150, 90, 14, 0.14);
    drawCeo(ctx, { x, y: y + 30, scale: 0.8, pose: lerpCeoPose(a, b, k) });
    caption(ctx, `IDLE > CHEER ${Math.round(k * 100)} %`, x, y + 210, 20);
  });
  const stretches: [number, number, string][] = [
    [0.75, 0, "SQUASH"],
    [1.25, 0, "STRETCH"],
    [1, 1, "BLINK"],
  ];
  stretches.forEach(([stretch, blink, text], i) => {
    const x = 1720 + i * 240;
    groundShadow(ctx, x, y + 150, 80, 12, 0.14);
    drawCeo(ctx, { x, y: y + 150 - 100 * stretch * 0.8, scale: 0.8, pose: ceoPose("idle", 0), stretch, blink });
    caption(ctx, text, x, y + 210, 20);
  });
}

export const ceoSheet: Sheet = {
  w: W,
  h: H,
  draw(ctx) {
    paper(ctx, W, H);
    title(ctx, "BATON CORP. CEO", "Ten poses, five expressions plus dizzy, blending, squash and blink. One rig, arms of one length.");
    poses(ctx);
    divider(ctx, 60, 1480, W - 60, 1480);
    expressions(ctx, 1760);
    divider(ctx, 60, 1990, W - 60, 1990);
    blends(ctx, 2140);
  },
};
