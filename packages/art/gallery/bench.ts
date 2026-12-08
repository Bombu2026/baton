// Frame-cost benchmark: full scenes (decor, characters, props, live HUD) at 1080x1920.

import { blinkAt } from "../src/geom";
import { ceoPose, drawCeo } from "../src/ceo";
import { EMPLOYEES, drawEmployee, staffPose } from "../src/people";
import { drawBill, drawCoin, drawIdeaBox } from "../src/props";
import { drawBatonCells, drawBatonSpin, pieceCells, type BatonCell } from "../src/baton";
import { CABINET_DEFAULT, createCabinetScene, createDuctScene, createOpenSpaceScene, createRelayScene, drawPartition, drawPartitionShadow, drawRelayZone } from "../src/scenes";
import { drawFloatingText, drawHudBand, drawProgress, drawScore, drawStatPill } from "../src/hud";
import type { Sheet } from "./sheet-kit";

type Frame = (ctx: CanvasRenderingContext2D, t: number) => void;

function hud(ctx: CanvasRenderingContext2D, t: number): void {
  drawHudBand(ctx, 0, 190);
  drawStatPill(ctx, { x: 34, y: 50, icon: "walls", text: "8/48" });
  drawScore(ctx, { x: 540, y: 150, value: 120 + Math.floor(t) });
  drawStatPill(ctx, { x: 766, y: 50, icon: "timer", text: `${61 - Math.floor(t)}s`, frac: 0.6 });
  drawFloatingText(ctx, { x: 300, y: 1200, text: "+15", sub: "CENTERED", age: t % 0.9 });
}

function frames(): Record<string, Frame> {
  const o = { pixelRatio: 1 };
  const duct = createDuctScene(o);
  const relay = createRelayScene(o);
  const office = createOpenSpaceScene(o);
  const cabinet = createCabinetScene(o);
  const board: BatonCell[] = [];
  for (let r = 0; r < 6; r++) for (const c of pieceCells(r % 2 ? "tonfa-long" : "shaft-4", r % 4)) board.push({ ...c, col: c.col + (r % 2) * 4, row: c.row + 8 + (r % 3) * 2 });
  return {
    duct(ctx, t) {
      const scroll = t * 540;
      duct.drawBack(ctx, scroll, t);
      const walls = [0, 1].map((i) => ({ x: 900 - ((scroll + i * 650) % 1300), w: 156, gapTop: 640 + i * 40, gapBottom: 1160, index: i + Math.floor((scroll + i * 650) / 1300) * 2 }));
      for (const w of walls) drawPartitionShadow(ctx, w);
      for (const w of walls) drawPartition(ctx, w);
      for (let k = 0; k < 6; k++) drawBill(ctx, { x: 100 + k * 30, y: 900 + k * 40, angle: t * 3 + k, flip: Math.sin(t * 5 + k) });
      for (let k = 0; k < 3; k++) drawCoin(ctx, { x: 60 + k * 60, y: 1100, spin: Math.sin(t * 6 + k) });
      drawCeo(ctx, { x: 330, y: 970, scale: 1.05, pose: ceoPose("fly", t), blink: blinkAt(t), velocity: [420, -80] });
      duct.drawFront(ctx, scroll);
      hud(ctx, t);
    },
    relay(ctx, t) {
      const scroll = t * 300;
      relay.drawBack(ctx, scroll, t);
      drawRelayZone(ctx, { x0: 640, x1: 860, lineX: 750, label: "MEDIUM" });
      const a = EMPLOYEES[0];
      const b = EMPLOYEES[2];
      if (a) drawEmployee(ctx, { x: 380, y: 1530, scale: 1.15, look: a, pose: staffPose("run", t), blink: blinkAt(t, 1) });
      if (b) drawEmployee(ctx, { x: 790, y: 1530, scale: 1.15, look: b, pose: staffPose("reach", t), blink: blinkAt(t, 2) });
      relay.drawFront(ctx, scroll);
      hud(ctx, t);
    },
    openspace(ctx, t) {
      office.drawBack(ctx, 2, t);
      drawIdeaBox(ctx, { x: 700, y: 1700, scale: 1.1, planted: null });
      drawBatonSpin(ctx, { x: 560, y: 1180 - Math.sin(t) * 200, angle: t * 12, length: 150, spin: 26 });
      drawCeo(ctx, { x: 260, y: 1660, scale: 1.05, pose: ceoPose("wait", t), blink: blinkAt(t) });
      hud(ctx, t);
    },
    cabinet(ctx, t) {
      cabinet.drawBack(ctx);
      drawBatonCells(ctx, board, { x: CABINET_DEFAULT.x, y: CABINET_DEFAULT.y, size: CABINET_DEFAULT.cell });
      drawBatonCells(ctx, pieceCells("tonfa-short", Math.floor(t) % 4), { x: CABINET_DEFAULT.x + 324, y: CABINET_DEFAULT.y + 216 + (t % 1) * 108, size: CABINET_DEFAULT.cell });
      hud(ctx, t);
    },
  };
}

/** Which rasteriser the page runs on, from a WebGL probe. */
function renderer(): string {
  const gl = document.createElement("canvas").getContext("webgl");
  if (!gl) return "renderer: unknown";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return `renderer: ${info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "unknown"}`;
}

export const benchSheet: Sheet = {
  w: 1080,
  h: 1920,
  draw(ctx) {
    const list = frames();
    const results: string[] = [renderer()];
    for (const [name, frame] of Object.entries(list)) {
      for (let i = 0; i < 30; i++) frame(ctx, i / 60);
      ctx.getImageData(0, 0, 1, 1);
      const n = 300;
      const start = performance.now();
      for (let i = 0; i < n; i++) frame(ctx, 0.5 + i / 60);
      ctx.getImageData(0, 0, 1, 1);
      results.push(`${name}: ${((performance.now() - start) / n).toFixed(2)} ms/frame`);
    }
    window.__report = results.join(" | ");
  },
};
