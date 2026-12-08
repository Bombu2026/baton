// Per-component costs for the duct frame.

import { blinkAt } from "../src/geom";
import { ceoPose, drawCeo } from "../src/ceo";
import { drawBill } from "../src/props";
import { createDuctScene, drawPartition, drawPartitionShadow } from "../src/scenes";
import { drawHudBand, drawScore, drawStatPill } from "../src/hud";
import type { Sheet } from "./sheet-kit";

export const benchPartsSheet: Sheet = {
  w: 1080,
  h: 1920,
  draw(ctx) {
    const duct = createDuctScene({ pixelRatio: 1 });
    const time = (name: string, n: number, f: (i: number) => void): string => {
      for (let i = 0; i < 10; i++) f(i);
      ctx.getImageData(0, 0, 1, 1);
      const a = performance.now();
      for (let i = 0; i < n; i++) {
        f(i);
        ctx.getImageData(0, 0, 1, 1);
      }
      return `${name} ${((performance.now() - a) / n).toFixed(2)}`;
    };
    const out = [
      time("back-static", 120, () => duct.drawBack(ctx, 2000, 1)),
      time("front-static", 120, () => duct.drawFront(ctx, 2000)),
      time("back-scroll", 240, (i) => duct.drawBack(ctx, 3000 + i * 9, i / 60)),
      time("partitions", 120, (i) => {
        const w = { x: 300, w: 156, gapTop: 640, gapBottom: 1160, index: i };
        drawPartitionShadow(ctx, w);
        drawPartition(ctx, w);
      }),
      time("ceo", 120, (i) => drawCeo(ctx, { x: 330, y: 970, scale: 1.05, pose: ceoPose("fly", i / 60), blink: blinkAt(i / 60) })),
      time("bills6", 120, (i) => {
        for (let k = 0; k < 6; k++) drawBill(ctx, { x: 100 + k * 30, y: 900, angle: i + k, flip: 0.5 });
      }),
      time("hud", 120, (i) => {
        drawHudBand(ctx, 0, 190);
        drawStatPill(ctx, { x: 34, y: 50, icon: "walls", text: "8/48" });
        drawScore(ctx, { x: 540, y: 150, value: i });
        drawStatPill(ctx, { x: 766, y: 50, icon: "timer", text: "61s", frac: 0.6 });
      }),
      time("clear", 120, () => ctx.clearRect(0, 0, 1080, 1920)),
    ];
    window.__report = out.join(" | ");
  },
};
