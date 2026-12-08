// Props sheet: every office prop, with variants.

import {
  drawArrowSign,
  drawBadge,
  drawBill,
  drawClock,
  drawCoin,
  drawDustBunny,
  drawFan,
  drawFilingCabinet,
  drawFolder,
  drawForecastBoard,
  drawIdeaBox,
  drawMonitor,
  drawMug,
  drawPaperBall,
  drawPaperPlane,
  drawPlant,
  drawStickyNote,
} from "../src/props";
import { caption, divider, paper, title, type Sheet } from "./sheet-kit";

const W = 2400;
const H = 2000;

export const propsSheet: Sheet = {
  w: W,
  h: H,
  draw(ctx) {
    paper(ctx, W, H);
    title(ctx, "OFFICE PROPS", "Ink outline, two shadow tones, a highlight. Money in gold and mint, furniture in cream and green.");
    const row1 = 400;
    drawBill(ctx, { x: 140, y: row1 - 40, angle: -0.2 });
    drawBill(ctx, { x: 240, y: row1 + 10, angle: 0.4, flip: 0.45 });
    caption(ctx, "BILL", 190, row1 + 120);
    drawCoin(ctx, { x: 380, y: row1 - 30 });
    drawCoin(ctx, { x: 440, y: row1 + 10, spin: 0.5 });
    drawCoin(ctx, { x: 480, y: row1 - 40, spin: 0.15 });
    caption(ctx, "COIN", 430, row1 + 120);
    drawStickyNote(ctx, { x: 640, y: row1 - 30, angle: -0.1, mark: "chart" });
    drawStickyNote(ctx, { x: 720, y: row1 + 20, angle: 0.12, color: "mint", mark: "gm" });
    drawStickyNote(ctx, { x: 800, y: row1 - 20, angle: 0.05, color: "coral", mark: "heart" });
    caption(ctx, "STICKY NOTES", 720, row1 + 120);
    drawPaperPlane(ctx, { x: 1060, y: row1 - 20, angle: -0.12, trail: 120 });
    caption(ctx, "PAPER PLANE", 1000, row1 + 120);
    drawFolder(ctx, { x: 1260, y: row1 });
    caption(ctx, "FOLDER", 1260, row1 + 120);
    drawMug(ctx, { x: 1470, y: row1 + 10, steam: 0.4 });
    caption(ctx, "MUG", 1470, row1 + 120);
    drawPaperBall(ctx, { x: 1640, y: row1 + 10 });
    drawDustBunny(ctx, { x: 1760, y: row1, look: 1 });
    caption(ctx, "PAPER BALL, DUST BUNNY", 1700, row1 + 120);
    drawBadge(ctx, { x: 1980, y: row1 - 50, name: "CEO" });
    caption(ctx, "BADGE", 1980, row1 + 120);
    divider(ctx, 60, 580, W - 60, 580);
    const row2 = 1100;
    drawPlant(ctx, { x: 150, y: row2, scale: 1.4 });
    caption(ctx, "PLANT", 150, row2 + 70);
    drawMonitor(ctx, { x: 420, y: row2, content: "chart" });
    drawMonitor(ctx, { x: 640, y: row2, content: "code", scale: 0.8 });
    caption(ctx, "SCREENS", 530, row2 + 70);
    drawForecastBoard(ctx, { x: 920, y: row2 });
    caption(ctx, "Q4 FORECAST", 920, row2 + 70);
    drawIdeaBox(ctx, { x: 1260, y: row2, planted: -0.25 });
    caption(ctx, "IDEA BOX", 1260, row2 + 70);
    drawFilingCabinet(ctx, { x: 1560, y: row2, open: 1 });
    caption(ctx, "FILING CABINET", 1560, row2 + 70);
    drawClock(ctx, { x: 1820, y: row2 - 200 });
    caption(ctx, "CLOCK", 1820, row2 - 100);
    drawFan(ctx, { x: 2120, y: row2, spin: 0.4, blur: 0.7 });
    caption(ctx, "FAN", 2120, row2 + 70);
    divider(ctx, 60, 1250, W - 60, 1250);
    drawArrowSign(ctx, { x: 120, y: 1350 });
    drawArrowSign(ctx, { x: 500, y: 1350, lines: ["HR", "THIS WAY"], dir: -1 });
    drawArrowSign(ctx, { x: 880, y: 1350, lines: ["BOARDROOM"] });
    caption(ctx, "ARROW SIGNS", 640, 1500);
    const small = [0.33, 0.5];
    small.forEach((s, i) => {
      const y = 1640 + i * 160;
      const x0 = 1300;
      drawCoin(ctx, { x: x0, y, scale: s });
      drawBill(ctx, { x: x0 + 70, y, scale: s });
      drawStickyNote(ctx, { x: x0 + 150, y, scale: s });
      drawMug(ctx, { x: x0 + 230, y, scale: s });
      drawPlant(ctx, { x: x0 + 320, y: y + 30, scale: s });
      drawMonitor(ctx, { x: x0 + 440, y: y + 40, scale: s });
      drawIdeaBox(ctx, { x: x0 + 600, y: y + 40, scale: s });
      drawClock(ctx, { x: x0 + 740, y, scale: s });
      drawFan(ctx, { x: x0 + 860, y: y + 50, scale: s * 0.7, blur: 1, spin: 1 });
    });
    caption(ctx, "AT GAME SIZE (1/3 AND 1/2)", 1750, 1560);
  },
};
