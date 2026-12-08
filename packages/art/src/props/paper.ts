// Small office props: money, paper and desk clutter. All in art units (the 1080x1920 frame).

import { BILL, BRAND, CORAL, DUST, GOLD, INK, NOTE_CORAL, NOTE_GOLD, NOTE_MINT, PAPER, PANEL, type Ramp } from "../palette";
import { at, ellipse, inked, label, roundRect, shaded, smoothClosed, type Ctx } from "../kit";
import { drawBaton } from "../baton";

export interface PropPlacement {
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
  readonly angle?: number;
}

const place = (ctx: Ctx, o: PropPlacement, paint: () => void): void => at(ctx, o.x, o.y, o.angle ?? 0, o.scale ?? 1, paint);

/** Banknote with the baton emblem. `flip` in [-1, 1] squashes it as it tumbles. */
export function drawBill(ctx: Ctx, o: PropPlacement & { readonly flip?: number }): void {
  place(ctx, o, () => {
    ctx.scale(Math.max(0.18, Math.abs(o.flip ?? 1)), 1);
    const p = roundRect(-40, -22, 80, 44, 6);
    shaded(ctx, p, { ramp: BILL, shade: [0, 8], light: [0, 4] }, 6, 0);
    ctx.strokeStyle = BRAND.green;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-33, -15, 66, 30);
    inked(ctx, ellipse(0, 0, 13, 11), "#ffffff", 2.5);
    drawBaton(ctx, { x: 0, y: 1, angle: -0.6, length: 20, detail: "simple", line: 1.4 });
    label(ctx, "B", -26, -3, { size: 11, color: BRAND.green });
    label(ctx, "B", 26, 13, { size: 11, color: BRAND.green });
  });
}

/** Gold coin seen at an angle; `spin` in [-1, 1] narrows it as it turns. */
export function drawCoin(ctx: Ctx, o: PropPlacement & { readonly spin?: number }): void {
  place(ctx, o, () => {
    const w = 20 * Math.max(0.15, Math.abs(o.spin ?? 1));
    const c = ellipse(0, 0, w, 20);
    ctx.fillStyle = INK;
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.stroke(ellipse(2, 3, w, 20));
    shaded(ctx, c, { ramp: GOLD, shade: [3, 4], deep: [1, 1.5], light: [2, 2] }, 6, 0);
    ctx.fillStyle = GOLD.shade;
    ctx.fill(ellipse(0, 1, w * 0.55, 11));
    if (w > 8) {
      ctx.fillStyle = GOLD.deep;
      ctx.font = `800 ${Math.round(16 * (w / 20))}px Manrope, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.save();
      ctx.scale(w / 20, 1);
      ctx.fillText("B", 0, 2);
      ctx.restore();
    }
    ctx.fillStyle = "#ffffff";
    ctx.fill(ellipse(-w * 0.42, -9, Math.max(1.5, w * 0.16), 4, -0.3));
  });
}

export type NoteMark = "check" | "chart" | "gm" | "lines" | "heart" | "blank";
const NOTE_RAMPS: Readonly<Record<"gold" | "mint" | "coral", Ramp>> = { gold: NOTE_GOLD, mint: NOTE_MINT, coral: NOTE_CORAL };

/** Sticky note with a curled corner and a scribble. */
export function drawStickyNote(ctx: Ctx, o: PropPlacement & { readonly color?: "gold" | "mint" | "coral"; readonly mark?: NoteMark }): void {
  const ramp = NOTE_RAMPS[o.color ?? "gold"];
  place(ctx, o, () => {
    ctx.fillStyle = "rgba(10,28,21,0.12)";
    ctx.fill(roundRect(-31, -29, 68, 68, 4));
    const p = new Path2D();
    p.moveTo(-34, -34);
    p.lineTo(34, -34);
    p.lineTo(34, 22);
    p.quadraticCurveTo(30, 34, 18, 34);
    p.lineTo(-34, 34);
    p.closePath();
    shaded(ctx, p, { ramp, shade: [0, 10], light: [0, 3] }, 6, 0);
    const curl = new Path2D();
    curl.moveTo(34, 22);
    curl.quadraticCurveTo(22, 20, 18, 34);
    curl.quadraticCurveTo(30, 34, 34, 22);
    curl.closePath();
    inked(ctx, curl, ramp.light, 3);
    ctx.fillStyle = ramp.shade;
    ctx.fillRect(-31, -31, 62, 9);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    noteMark(ctx, o.mark ?? "check");
  });
}

function noteMark(ctx: Ctx, mark: NoteMark): void {
  ctx.beginPath();
  switch (mark) {
    case "check":
      ctx.moveTo(-16, 2);
      ctx.lineTo(-4, 14);
      ctx.lineTo(18, -10);
      break;
    case "chart":
      ctx.moveTo(-20, 18);
      ctx.lineTo(-6, 4);
      ctx.lineTo(4, 12);
      ctx.lineTo(20, -12);
      ctx.moveTo(10, -12);
      ctx.lineTo(20, -12);
      ctx.lineTo(20, -2);
      break;
    case "gm":
      label(ctx, "GM", 0, 14, { size: 26, color: INK });
      break;
    case "heart":
      ctx.moveTo(0, 16);
      ctx.bezierCurveTo(-26, 0, -12, -18, 0, -6);
      ctx.bezierCurveTo(12, -18, 26, 0, 0, 16);
      break;
    case "lines":
      for (const [y, w] of [[-10, 40], [2, 34], [14, 38]] as const) {
        ctx.moveTo(-20, y);
        ctx.lineTo(-20 + w, y);
      }
      break;
    case "blank":
      break;
  }
  ctx.stroke();
}

/** Folded paper plane, optionally with its dotted flight trail. */
export function drawPaperPlane(ctx: Ctx, o: PropPlacement & { readonly trail?: number }): void {
  if (o.trail && o.trail > 0) {
    const s = o.scale ?? 1;
    ctx.save();
    ctx.strokeStyle = "rgba(150,112,58,0.4)";
    ctx.lineWidth = 4 * s;
    ctx.setLineDash([2 * s, 14 * s]);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(o.x - 60 * s, o.y + 14 * s);
    ctx.bezierCurveTo(o.x - 140 * s, o.y + 40 * s, o.x - 200 * s, o.y - 30 * s, o.x - (60 + o.trail) * s, o.y + 6 * s);
    ctx.stroke();
    ctx.restore();
  }
  place(ctx, o, () => {
    const top = new Path2D();
    top.moveTo(46, 0);
    top.lineTo(-40, -22);
    top.lineTo(-22, 2);
    top.closePath();
    const fold = new Path2D();
    fold.moveTo(46, 0);
    fold.lineTo(-22, 2);
    fold.lineTo(-30, 18);
    fold.closePath();
    inked(ctx, fold, PAPER.shade, 5);
    inked(ctx, top, PAPER.base, 5);
    ctx.strokeStyle = PAPER.deep;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(40, -1);
    ctx.lineTo(-30, -14);
    ctx.stroke();
  });
}

/** Manila folder with a tab, papers peeking out and a label. */
export function drawFolder(ctx: Ctx, o: PropPlacement & { readonly label?: string; readonly color?: Ramp }): void {
  const r = o.color ?? GOLD;
  place(ctx, o, () => {
    const back = new Path2D();
    back.moveTo(-60, -40);
    back.lineTo(-20, -40);
    back.lineTo(-12, -50);
    back.lineTo(20, -50);
    back.lineTo(26, -40);
    back.lineTo(60, -40);
    back.lineTo(60, 40);
    back.lineTo(-60, 40);
    back.closePath();
    shaded(ctx, back, { ramp: r, shade: [0, 0], deep: [0, 0] }, 6, 0);
    ctx.fillStyle = r.deep;
    ctx.fill(roundRect(-56, -36, 112, 72, 4));
    inked(ctx, roundRect(-50, -46, 92, 70, 3), PAPER.base, 4);
    inked(ctx, roundRect(-44, -40, 94, 66, 3), PAPER.light, 4);
    const front = new Path2D();
    front.moveTo(-60, -20);
    front.lineTo(60, -24);
    front.lineTo(56, 40);
    front.lineTo(-60, 40);
    front.closePath();
    shaded(ctx, front, { ramp: r, shade: [0, 8], light: [0, 4] }, 6, 3);
    inked(ctx, roundRect(-40, -6, 80, 20, 3), PAPER.base, 3);
    label(ctx, o.label ?? "TOP SECRET", 0, 9, { size: 10, color: CORAL.deep });
  });
}

/** "CEO MODE" mug with steam. */
export function drawMug(ctx: Ctx, o: PropPlacement & { readonly steam?: number; readonly text?: string }): void {
  place(ctx, o, () => {
    ctx.fillStyle = "rgba(10,28,21,0.15)";
    ctx.fill(ellipse(4, 30, 46, 10));
    const handle = new Path2D();
    handle.arc(34, 0, 16, -1.3, 1.3);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16;
    ctx.stroke(handle);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 7;
    ctx.stroke(handle);
    const body = new Path2D();
    body.moveTo(-32, -30);
    body.lineTo(32, -30);
    body.lineTo(28, 26);
    body.quadraticCurveTo(0, 34, -28, 26);
    body.closePath();
    shaded(ctx, body, { ramp: PAPER, shade: [10, 0], deep: [4, 0], light: [-4, 0] }, 7, 4);
    inked(ctx, ellipse(0, -30, 32, 8), "#6b3d22", 4);
    ctx.fillStyle = "#8a5634";
    ctx.fill(ellipse(-6, -31, 14, 3));
    const words = (o.text ?? "CEO MODE").split(" ");
    words.forEach((w, i) => label(ctx, w, -2, 4 + i * 15 - (words.length - 1) * 4, { size: 15, color: BRAND.green }));
    const steam = o.steam ?? 0;
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    for (const dx of [-10, 8]) {
      ctx.beginPath();
      ctx.moveTo(dx, -42);
      ctx.bezierCurveTo(dx - 10, -56 + Math.sin(steam * 3 + dx) * 3, dx + 10, -66, dx, -80);
      ctx.stroke();
    }
  });
}

/** Crumpled paper ball. */
export function drawPaperBall(ctx: Ctx, o: PropPlacement): void {
  place(ctx, o, () => {
    const p = smoothClosed([[-26, 0], [-18, -20], [2, -26], [22, -16], [26, 4], [12, 20], [-10, 20]]);
    ctx.fillStyle = "rgba(10,28,21,0.15)";
    ctx.fill(ellipse(4, 22, 30, 7));
    shaded(ctx, p, { ramp: PAPER, shade: [6, 7], light: [3, 3] }, 6, 0);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, -8);
    ctx.lineTo(2, 2);
    ctx.lineTo(14, -10);
    ctx.moveTo(-4, 12);
    ctx.lineTo(8, 6);
    ctx.stroke();
  });
}

/** Grey fluff ball with eyes, the duct's mascot. */
export function drawDustBunny(ctx: Ctx, o: PropPlacement & { readonly look?: number }): void {
  place(ctx, o, () => {
    const pts: [number, number][] = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = i % 2 === 0 ? 34 : 27;
      pts.push([Math.cos(a) * r, Math.sin(a) * r * 0.86]);
    }
    shaded(ctx, smoothClosed(pts), { ramp: DUST, shade: [5, 7], light: [4, 4] }, 7, 0);
    const look = o.look ?? 0;
    for (const dx of [-10, 10]) {
      inked(ctx, ellipse(dx + look * 3, -4, 8, 10), "#ffffff", 3);
      ctx.fillStyle = INK;
      ctx.fill(ellipse(dx + look * 6, -3, 4, 5.5));
    }
  });
}

/** ID badge on a lanyard: photo, name bar, logo stripe. */
export function drawBadge(ctx: Ctx, o: PropPlacement & { readonly name?: string }): void {
  place(ctx, o, () => {
    inked(ctx, roundRect(-26, 0, 52, 68, 7), "#ffffff", 5);
    ctx.fillStyle = PANEL.base;
    ctx.fillRect(-23, 3, 46, 14);
    ctx.fillStyle = CORAL.base;
    ctx.fill(ellipse(0, 36, 12, 12));
    ctx.fillStyle = INK;
    ctx.fillRect(-14, 54, 28, 4);
    if (o.name) label(ctx, o.name, 0, 14, { size: 9, color: "#ffffff" });
  });
}
