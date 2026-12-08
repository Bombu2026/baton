// HUD sheet: pills, score, progress, floating texts, streak badges, start and end cards.

import { BRAND } from "../src/palette";
import { drawEndCard, drawFloatingText, drawHudBand, drawProgress, drawScore, drawStartCard, drawStatPill, drawStreakBadge } from "../src/hud";
import { caption, paper, title, type Sheet } from "./sheet-kit";

const W = 2400;
const H = 2200;

export const hudSheet: Sheet = {
  w: W,
  h: H,
  draw(ctx) {
    paper(ctx, W, H);
    title(ctx, "GAME HUD", "Art units of the 1080x1920 frame: a 50 px number is 17 logical px on the phone.");
    ctx.save();
    ctx.translate(60, 200);
    drawHudBand(ctx, 0, 190);
    drawStatPill(ctx, { x: 34, y: 50, icon: "walls", text: "8/48" });
    drawScore(ctx, { x: 540, y: 150, value: 120 });
    drawStatPill(ctx, { x: 766, y: 50, icon: "timer", text: "61s", frac: 0.68 });
    ctx.restore();
    ctx.save();
    ctx.translate(60, 430);
    drawHudBand(ctx, 0, 150);
    drawProgress(ctx, { x: 196, y: 75, w: 688, value: 8, total: 48, left: "MAILROOM", right: "BOARDROOM" });
    ctx.restore();
    ctx.save();
    ctx.translate(60, 620);
    ctx.fillStyle = BRAND.forestDeep;
    ctx.fillRect(0, 0, 1080, 150);
    drawStatPill(ctx, { x: 30, y: 30, icon: "baton", text: "12/24" });
    drawStatPill(ctx, { x: 330, y: 30, icon: "target", text: "9", w: 200 });
    drawStatPill(ctx, { x: 550, y: 30, icon: "rows", text: "3", w: 200 });
    drawStatPill(ctx, { x: 770, y: 30, icon: "timer", text: "7s", frac: 0.12, alert: true, w: 280 });
    ctx.restore();
    caption(ctx, "PILLS, SCORE, PROGRESS", 600, 820);
    drawFloatingText(ctx, { x: 260, y: 1050, text: "+15", sub: "CENTERED", age: 0.3, burst: true });
    drawFloatingText(ctx, { x: 660, y: 1020, text: "PERFECT", age: 0.3, tone: "mint", size: 80 });
    drawFloatingText(ctx, { x: 980, y: 1060, text: "LATE", age: 0.3, tone: "coral", size: 70, sub: "-1 S" });
    drawFloatingText(ctx, { x: 300, y: 1300, text: "+100", age: 0.25, size: 90 });
    drawFloatingText(ctx, { x: 640, y: 1300, text: "GOOD", age: 0.3, tone: "cream", size: 70 });
    drawStreakBadge(ctx, { x: 920, y: 1290, count: 3, heat: 0.2 });
    drawStreakBadge(ctx, { x: 920, y: 1640, count: 8, heat: 1, t: 0.4 });
    drawFloatingText(ctx, { x: 420, y: 1600, text: "x2", sub: "SWISH!", age: 0.4, tone: "gold", size: 110, burst: true });
    caption(ctx, "FLOATING TEXT AND STREAK", 600, 1830);
    ctx.save();
    ctx.translate(1290, 180);
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = "#cfe0d6";
    ctx.fillRect(0, 0, 1080, 1920);
    drawStartCard(ctx, { width: 1080, height: 1920, title: "Helicopter Money", gesture: "tap", lines: ["Tap to spin the baton.", "Fly through every gap."], t: 0.9 });
    ctx.restore();
    ctx.save();
    ctx.translate(1850, 180);
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = "#cfe0d6";
    ctx.fillRect(0, 0, 1080, 1920);
    drawStartCard(ctx, { width: 1080, height: 1920, title: "Suggestion Box", gesture: "swipe-up", lines: ["Swipe up to throw.", "Mind the air con."], t: 0.6 });
    ctx.restore();
    ctx.save();
    ctx.translate(1290, 1180);
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = "#cfe0d6";
    ctx.fillRect(0, 0, 1080, 1920);
    drawEndCard(ctx, { width: 1080, height: 1920, title: "Shift over", score: 640, best: 705, stats: [["Gaps cleared", "44/48"], ["Centered", "36"], ["Time", "88 s"]], badge: "TOP 10", t: 2 });
    ctx.restore();
    caption(ctx, "START AND END CARDS (HALF SIZE)", 1830, 2160);
  },
};
