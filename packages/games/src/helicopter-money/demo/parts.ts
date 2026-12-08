// Cost of each layer on its own, rasterised (a one-pixel read after each draw), minus the cost of
// that read alone. Bench only: tells where the frame time goes.

import { createDuctScene, drawPartition, type Ctx } from "@baton/art";
import { drawHeliCeo } from "../render-ceo";
import { drawBands, drawBottomHud, drawTopHud } from "../render-hud";

const RUNS = 60;

function timed(ctx: CanvasRenderingContext2D, draw: () => void): number {
  const t0 = performance.now();
  for (let i = 0; i < RUNS; i++) {
    ctx.save();
    draw();
    ctx.restore();
    ctx.getImageData(0, 0, 1, 1);
  }
  return (performance.now() - t0) / RUNS;
}

export function benchParts(ctx: CanvasRenderingContext2D, pixelRatio: number): string {
  const art = ctx as unknown as Ctx;
  const scene = createDuctScene({ pixelRatio });
  scene.drawBack(art, 0, 0);
  scene.drawFront(art, 0);
  const inArt = (draw: () => void) => () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(pixelRatio, pixelRatio);
    draw();
  };
  let k = 0;
  const parts: Record<string, () => void> = {
    flush: () => undefined,
    back: inArt(() => scene.drawBack(art, (k += 6), k / 360)),
    backStill: inArt(() => scene.drawBack(art, 200, 0)),
    backCold: inArt(() => scene.drawBack(art, (k += 2000), 0)),
    veil: inArt(() => {
      ctx.fillStyle = "rgba(251,242,223,0.3)";
      ctx.fillRect(0, 192, 1080, 1584);
    }),
    front: inArt(() => scene.drawFront(art, (k += 6))),
    partition: inArt(() => drawPartition(art, { x: 500, w: 156, gapTop: 700, gapBottom: 1200, index: (k += 1) })),
    ceo: inArt(() =>
      drawHeliCeo(art, { x: 300, y: 980, t: (k += 1) / 60, tapAge: k % 30, vy: 2, expression: "neutral", rotorAngle: k * 0.3, rotorBlur: 0.6, mode: "fly" }),
    ),
    hud: inArt(() => {
      drawBands(art);
      drawTopHud(art, { passes: 12, score: 180, seconds: 65, frac: 0.7, hurry: false, scorePop: 0, passPop: 0, timePop: 0 });
      drawBottomHud(art, 12);
    }),
  };
  const raw = Object.fromEntries(Object.entries(parts).map(([name, draw]) => [name, timed(ctx, draw)]));
  const base = raw.flush ?? 0;
  return Object.entries(raw)
    .map(([name, ms]) => `${name}=${(name === "flush" ? ms : Math.max(0, ms - base)).toFixed(2)}ms`)
    .join(" ");
}
