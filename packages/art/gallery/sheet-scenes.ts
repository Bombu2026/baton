// One sheet per decor, each with characters in it, at the game frame (1080x1920 art units).

import { blinkAt } from "../src/geom";
import { ceoPose, drawCeo } from "../src/ceo";
import { drawBill, drawCoin } from "../src/props";
import { CABINET_DEFAULT, createCabinetScene, createDuctScene, createOpenSpaceScene, createRelayScene, drawPartition, drawPartitionShadow, drawRelayZone } from "../src/scenes";
import { drawBatonCells, drawBatonSpin, pieceCells, type BatonCell } from "../src/baton";
import { drawIdeaBox } from "../src/props";
import { drawFloatingText, drawHudBand, drawProgress, drawScore, drawStatPill, drawStreakBadge } from "../src/hud";

function topHud(ctx: CanvasRenderingContext2D, left: Parameters<typeof drawStatPill>[1], score: number, right: Parameters<typeof drawStatPill>[1]): void {
  drawHudBand(ctx, 0, 192);
  drawStatPill(ctx, left);
  drawScore(ctx, { x: 540, y: 158, value: score });
  drawStatPill(ctx, right);
}
import { EMPLOYEES, drawEmployee, staffPose } from "../src/people";
import { groundShadow } from "../src/kit";
import type { Sheet } from "./sheet-kit";

const W = 1080;
const H = 1920;

export const ductSheet: Sheet = {
  w: W,
  h: H,
  draw(ctx) {
    const scene = createDuctScene({ pixelRatio: 1 });
    const scroll = 2400;
    const t = 0.4;
    scene.drawBack(ctx, scroll, t);
    const walls = [
      { x: -48, w: 156, gapTop: 670, gapBottom: 1200, index: 8 },
      { x: 600, w: 156, gapTop: 640, gapBottom: 1140, index: 9 },
    ];
    for (const w of walls) drawPartitionShadow(ctx, w);
    for (const w of walls) drawPartition(ctx, w);
    for (const [x, y, a, f] of [[138, 1056, 0.5, 0.9], [204, 966, -0.4, 0.45], [90, 900, 0.9, -0.7], [252, 1116, -0.15, 1]] as const) drawBill(ctx, { x, y, angle: a, flip: f });
    for (const [x, y] of [[174, 864], [336, 1164], [60, 1116]] as const) drawCoin(ctx, { x, y, spin: 0.6 });
    drawCeo(ctx, { x: 330, y: 970, scale: 1.05, pose: ceoPose("fly", t), blink: blinkAt(t), velocity: [420, -80] });
    scene.drawFront(ctx, scroll);
    drawFloatingText(ctx, { x: 276, y: 1300, text: "+15", sub: "CENTERED", age: 0.3, burst: true });
    drawStatPill(ctx, { x: 34, y: 54, icon: "walls", text: "8/48" });
    drawScore(ctx, { x: 540, y: 158, value: 120 });
    drawStatPill(ctx, { x: 766, y: 54, icon: "timer", text: "61s", frac: 0.68 });
    drawProgress(ctx, { x: 196, y: 1854, w: 688, value: 8, total: 48, left: "MAILROOM", right: "BOARDROOM" });
  },
};

/** Three screens of duct wall side by side, to judge variety. */
export const ductStripSheet: Sheet = {
  w: 3240 / 2,
  h: 1500 / 2,
  draw(ctx) {
    ctx.scale(0.5, 0.5);
    const scene = createDuctScene({ pixelRatio: 1 });
    for (let k = 0; k < 3; k++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(k * 1080, 0, 1080, 1500);
      ctx.clip();
      ctx.translate(k * 1080, -250);
      scene.drawBack(ctx, (5000 + k * 1080) / 0.9, 0);
      ctx.restore();
    }
  },
};

export const relaySheet: Sheet = {
  w: W,
  h: H,
  draw(ctx) {
    const scene = createRelayScene({ pixelRatio: 1 });
    const scroll = 1500;
    scene.drawBack(ctx, scroll, 0);
    drawRelayZone(ctx, { x0: 640, x1: 860, lineX: 750, label: "MEDIUM" });
    const runner = EMPLOYEES[0];
    const receiver = EMPLOYEES[2];
    if (runner && receiver) {
      groundShadow(ctx, 380, 1530, 90, 16, 0.2);
      drawEmployee(ctx, { x: 380, y: 1530, scale: 1.15, look: runner, pose: staffPose("run", 0.07) });
      groundShadow(ctx, 790, 1530, 90, 16, 0.2);
      drawEmployee(ctx, { x: 790, y: 1530, scale: 1.15, look: receiver, pose: staffPose("reach", 0.1) });
    }
    scene.drawFront(ctx, scroll);
    drawFloatingText(ctx, { x: 700, y: 1060, text: "PERFECT", age: 0.3, tone: "mint", size: 84 });
    topHud(ctx, { x: 34, y: 54, icon: "baton", text: "12/24" }, 1080, { x: 766, y: 54, icon: "timer", text: "38s", frac: 0.6 });
  },
};

export const openSpaceSheet: Sheet = {
  w: W,
  h: H,
  draw(ctx) {
    const scene = createOpenSpaceScene({ pixelRatio: 1 });
    scene.drawBack(ctx, 2, 0.3);
    drawIdeaBox(ctx, { x: 700, y: 1700, scale: 1.1, planted: null });
    drawBatonSpin(ctx, { x: 560, y: 1180, angle: 2.2, length: 150, spin: 26 });
    drawCeo(ctx, { x: 260, y: 1660, scale: 1.05, pose: ceoPose("throw", 0.62), velocity: [0, 0] });
    topHud(ctx, { x: 34, y: 54, icon: "target", text: "7/12" }, 21, { x: 766, y: 54, icon: "timer", text: "4s", frac: 0.8 });
    drawStreakBadge(ctx, { x: 930, y: 330, count: 4, t: 0.3 });
  },
};

export const cabinetSheet: Sheet = {
  w: W,
  h: H,
  draw(ctx) {
    const scene = createCabinetScene({ pixelRatio: 1 });
    scene.drawBack(ctx);
    const L = CABINET_DEFAULT;
    const board: BatonCell[] = [];
    const place = (name: string, turns: number, col: number, row: number): void => {
      for (const c of pieceCells(name, turns)) board.push({ ...c, col: c.col + col, row: c.row + row });
    };
    place("shaft-4", 0, 0, 13);
    place("tonfa-long", 2, 4, 10);
    place("shaft-3", 1, 0, 10);
    place("tonfa-short", 0, 1, 11);
    place("shaft-2", 0, 6, 11);
    place("tonfa-short-mirror", 1, 5, 9);
    drawBatonCells(ctx, board, { x: L.x, y: L.y, size: L.cell });
    drawBatonCells(ctx, pieceCells("tonfa-long-mirror", 0), { x: L.x + 2 * L.cell, y: L.y + 2 * L.cell, size: L.cell });
    drawBatonCells(ctx, pieceCells("tonfa-long-mirror", 0), { x: L.x + 2 * L.cell, y: L.y + 8 * L.cell, size: L.cell, mode: "ghost" });
    topHud(ctx, { x: 34, y: 54, icon: "rows", text: "6" }, 1300, { x: 766, y: 54, icon: "timer", text: "52s", frac: 0.58 });
  },
};
