// End of the flight, in art units. The kit's end card ends on a PLAY AGAIN button, but the site
// takes over after the outro, so this card keeps the same look without a button that does nothing.

import { BRAND, CORAL, FRAME, GOLD, INK, PANEL, FONT_TEXT, easeOutBack, inked, inkText, label, roundRect, sparkle, type Ctx } from "@baton/art";

const W = 1080;
const H = 1920;
const CARD_W = 820;
const CARD_H = 820;
const TOP = 560;
/** Seconds the card waits before counting, and how long the count lasts. */
export const COUNT_DELAY_S = 0.3;
export const COUNT_S = 1.1;

export interface EndCardSpec {
  readonly title: string;
  /** Ribbon under the title: the cause of a crash in coral, the arrival in mint. */
  readonly ribbon: { readonly text: string; readonly tone: "coral" | "mint" } | null;
  readonly score: number;
  readonly rows: readonly (readonly [string, string])[];
  readonly badge: string | null;
  readonly won: boolean;
}

const clamp01 = (k: number): number => Math.max(0, Math.min(1, k));
const outCubic = (k: number): number => 1 - (1 - clamp01(k)) ** 3;

/** Score shown `t` seconds after the card appeared. */
export function countedScore(score: number, t: number): number {
  return Math.round(score * outCubic((t - COUNT_DELAY_S) / COUNT_S));
}

function frame(ctx: Ctx, x: number, top: number, w: number, h: number): void {
  inked(ctx, roundRect(x + 10, top + 16, w, h, 40), INK, 0);
  const body = roundRect(x, top, w, h, 40);
  ctx.fillStyle = FRAME.base;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = FRAME.light;
  ctx.fillRect(x, top, w, 18);
  ctx.fillStyle = FRAME.shade;
  ctx.fillRect(x, top + h - 22, w, 22);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.stroke(body);
}

function ribbon(ctx: Ctx, text: string, tone: "coral" | "mint", y: number): void {
  const w = Math.max(360, text.length * 24 + 90);
  const rib = new Path2D();
  rib.moveTo(-w / 2, -30);
  rib.lineTo(w / 2, -30);
  rib.lineTo(w / 2 - 18, 0);
  rib.lineTo(w / 2, 30);
  rib.lineTo(-w / 2, 30);
  rib.lineTo(-w / 2 + 18, 0);
  rib.closePath();
  ctx.save();
  ctx.translate(W / 2, y);
  ctx.rotate(-0.03);
  ctx.save();
  ctx.translate(0, 7);
  inked(ctx, rib, INK, 0);
  ctx.restore();
  inked(ctx, rib, tone === "coral" ? CORAL.base : BRAND.baton, 6);
  inkText(ctx, { text, x: 0, y: 11, size: 30, fill: tone === "coral" ? "#ffffff" : BRAND.forest, line: 0, tracking: 3 });
  ctx.restore();
}

/** `t` in seconds since the card appeared; `dim` 0..1 darkens the scene behind it. */
export function drawEndCard(ctx: Ctx, spec: EndCardSpec, t: number): void {
  ctx.fillStyle = `rgba(10,28,21,${0.5 * clamp01(t / 0.25)})`;
  ctx.fillRect(0, 0, W, H);
  const intro = easeOutBack(clamp01(t / 0.38), 1.5);
  const cx = W / 2;
  const x = cx - CARD_W / 2;
  ctx.save();
  ctx.translate(cx, TOP + CARD_H / 2 + (1 - clamp01(t / 0.38)) * 260);
  ctx.scale(Math.max(0.01, intro), Math.max(0.01, intro));
  ctx.translate(-cx, -(TOP + CARD_H / 2));
  frame(ctx, x, TOP, CARD_W, CARD_H);
  const titleFill = ctx.createLinearGradient(0, TOP + 60, 0, TOP + 130);
  titleFill.addColorStop(0, "#fff7d6");
  titleFill.addColorStop(1, spec.won ? GOLD.base : BRAND.mint);
  inkText(ctx, { text: spec.title, x: cx, y: TOP + 118, size: 66, fill: titleFill, line: 13, drop: 6, tracking: 2 });
  if (spec.ribbon !== null) ribbon(ctx, spec.ribbon.text, spec.ribbon.tone, TOP + 182);
  const boxTop = TOP + 236;
  inked(ctx, roundRect(cx - 320, boxTop, 640, 240, 30), BRAND.forestDeep, 7);
  label(ctx, "SCORE", cx, boxTop + 56, { size: 28, color: BRAND.mint, tracking: 5 });
  const counted = countedScore(spec.score, t);
  const landed = t - COUNT_DELAY_S - COUNT_S;
  const land = landed > 0 && landed < 0.3 ? 1 + 0.16 * Math.sin((landed / 0.3) * Math.PI) : 1;
  ctx.save();
  ctx.translate(cx, boxTop + 196);
  const g = ctx.createLinearGradient(0, -110, 0, 0);
  g.addColorStop(0, "#fff7d6");
  g.addColorStop(1, GOLD.base);
  ctx.scale(land, land);
  inkText(ctx, { text: String(counted), x: 0, y: 0, size: 132, fill: g, line: 17, drop: 9 });
  ctx.restore();
  if (spec.badge !== null) {
    ctx.save();
    ctx.translate(cx + 266, boxTop + 30);
    ctx.rotate(0.16);
    inked(ctx, roundRect(-112, -32, 224, 64, 20), CORAL.base, 7);
    inkText(ctx, { text: spec.badge, x: 0, y: 11, size: 28, fill: "#ffffff", line: 0, tracking: 2 });
    ctx.restore();
  }
  if (landed > 0) {
    for (const [sx, sy, r] of [[cx - 300, boxTop + 30, 26], [cx + 318, boxTop + 220, 18], [cx - 250, boxTop + 214, 14]] as const) {
      const p = sparkle(sx, sy, r * Math.min(1, landed / 0.2));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.stroke(p);
      ctx.fillStyle = GOLD.light;
      ctx.fill(p);
    }
  }
  spec.rows.slice(0, 3).forEach(([k, v], i) => {
    const y = boxTop + 280 + i * 80;
    const show = clamp01((t - 0.35 - i * 0.12) / 0.2);
    if (show <= 0) return;
    ctx.save();
    ctx.globalAlpha *= show;
    inked(ctx, roundRect(cx - 320, y, 640, 64, 18), i % 2 ? FRAME.shade : FRAME.light, 5);
    label(ctx, k, cx - 290, y + 43, { size: 30, color: INK, align: "left", weight: 700, font: FONT_TEXT });
    label(ctx, v, cx + 290, y + 44, { size: 36, color: PANEL.deep, align: "right" });
    ctx.restore();
  });
  ctx.restore();
}
