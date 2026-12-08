// Cost of each painted part, for the frame budget. Not shipped.
import { blinkAt, blitStatic, ceoPose, defaultCanvasFactory, drawCeo, paintStatic, type Ctx } from "@baton/art";
import { paintCabinet, paintRoom } from "../render-scene";
import { fillRods } from "../render-baton";
import type { Rod } from "../render-baton";
import { drawRods } from "../render-baton";
import { drawHud, drawTray, drawCalendar } from "../render-hud";
import { pieceRods } from "../render-pieces";

export function partCosts(ctx: Ctx): string {
  const time = (name: string, run: (i: number) => void): string => {
    for (let i = 0; i < 20; i++) run(i);
    (ctx as CanvasRenderingContext2D).getImageData(0, 0, 1, 1);
    const n = 200;
    const start = performance.now();
    for (let i = 0; i < n; i++) run(i);
    (ctx as CanvasRenderingContext2D).getImageData(0, 0, 1, 1);
    return `${name} ${((performance.now() - start) / n).toFixed(2)}`;
  };
  const o = { pixelRatio: 1, factory: defaultCanvasFactory };
  const room = paintStatic(o, 0, 0, 1080, 1920, paintRoom);
  const cab = paintStatic(o, 0, 160, 900, 1650, paintCabinet);
  const full: Rod[] = [];
  for (let r = 4; r < 14; r++) for (let c = 0; c < 8; c++) if ((r * 7 + c * 3) % 5 !== 0) full.push({ col: c, row: r, mat: 1 + ((r + c) % 2), links: c % 4 === 3 ? 8 : c % 4 === 0 ? 2 : 10, cut: 0, vertical: false });
  return [
    time("room", () => blitStatic(ctx, room)),
    time("cabinet", () => blitStatic(ctx, cab)),
    time("roomZoom", () => {
      ctx.save();
      ctx.translate(540, 900);
      ctx.scale(1.02, 1.02);
      ctx.rotate(0.01);
      ctx.translate(-540, -900);
      blitStatic(ctx, room);
      ctx.restore();
    }),
    time("board66", () => {
      fillRods(ctx, full, { x: 55, y: 322, size: 96 }, "#1f4639");
      drawRods(ctx, full, { x: 48, y: 312, size: 96 });
    }),
    time("ceo", (i) => drawCeo(ctx, { x: 960, y: 1640, scale: 0.98, pose: ceoPose("idle", i / 60), blink: blinkAt(i / 60, 3), facing: -1 })),
    time("piece5", () => drawRods(ctx, pieceRods({ kind: 5, rot: 0, x: 2, y: 3 }), { x: 48, y: 312, size: 96 })),
    time("hud", (i) => drawHud(ctx, { score: 1234 + i, pop: 0, rows: 12, tick: 2000 + i, beat: 0 })),
    time("tray", () => drawTray(ctx, 5, 1)),
    time("calendar", () => drawCalendar(ctx, 2, 1)),
  ].join(", ");
}
