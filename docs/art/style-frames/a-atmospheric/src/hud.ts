import { alpha, type Ctx } from "./canvas";
import { BRAND } from "./palette";
import { VIEW } from "./world";

export interface HudState {
  readonly score: number;
  readonly passes: number;
  readonly total: number;
  readonly seconds: number;
}

export interface Popup {
  readonly points: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly age: number;
}

const DISPLAY = "Manrope, system-ui, sans-serif";
const TEXT = "'DM Sans', system-ui, sans-serif";
const MARGIN = 20;
const LABEL_Y = 26;
const VALUE_Y = 52;

// Canvas letterSpacing is missing on older Safari, so tracking is done by hand.
function tracked(ctx: Ctx, text: string, x: number, y: number, tracking: number, align: "left" | "center" | "right"): void {
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((s, w) => s + w, 0) + tracking * (text.length - 1);
  let cursor = align === "left" ? x : align === "center" ? x - total / 2 : x - total;
  ctx.textAlign = "left";
  [...text].forEach((ch, i) => {
    ctx.fillText(ch, cursor, y);
    cursor += (widths[i] ?? 0) + tracking;
  });
}

function label(ctx: Ctx, text: string, x: number, align: "left" | "center" | "right"): void {
  ctx.font = `700 9.5px ${TEXT}`;
  ctx.fillStyle = alpha(BRAND.mint, 0.75);
  tracked(ctx, text, x, LABEL_Y, 1.3, align);
}

function valueWithUnit(ctx: Ctx, main: string, unit: string, x: number, align: "left" | "right"): void {
  ctx.font = `800 21px ${DISPLAY}`;
  const mainW = ctx.measureText(main).width;
  ctx.font = `700 12px ${DISPLAY}`;
  const unitW = ctx.measureText(unit).width;
  const start = align === "left" ? x : x - mainW - unitW - 1;
  ctx.textAlign = "left";
  ctx.font = `800 21px ${DISPLAY}`;
  ctx.fillStyle = BRAND.cream;
  ctx.fillText(main, start, VALUE_Y);
  ctx.font = `700 12px ${DISPLAY}`;
  ctx.fillStyle = alpha(BRAND.cream, 0.5);
  ctx.fillText(unit, start + mainW + 1, VALUE_Y);
}

export function drawHud(ctx: Ctx, hud: HudState): void {
  ctx.save();
  ctx.textBaseline = "alphabetic";
  label(ctx, "PASSES", MARGIN, "left");
  valueWithUnit(ctx, String(hud.passes), `/${hud.total}`, MARGIN, "left");
  const track = 56;
  ctx.fillStyle = alpha(BRAND.cream, 0.12);
  ctx.fillRect(MARGIN, VALUE_Y + 5, track, 1.4);
  ctx.fillStyle = BRAND.mint;
  ctx.fillRect(MARGIN, VALUE_Y + 5, (track * hud.passes) / hud.total, 1.4);
  label(ctx, "TIME", VIEW.width - MARGIN, "right");
  valueWithUnit(ctx, String(hud.seconds), "s", VIEW.width - MARGIN, "right");
  label(ctx, "SCORE", VIEW.width / 2, "center");
  ctx.font = `800 30px ${DISPLAY}`;
  ctx.textAlign = "center";
  ctx.shadowColor = alpha(BRAND.mint, 0.35);
  ctx.shadowBlur = 10;
  ctx.fillStyle = BRAND.white;
  ctx.fillText(String(hud.score), VIEW.width / 2, VALUE_Y + 2);
  ctx.restore();
}

export function drawPopup(ctx: Ctx, popup: Popup): void {
  const fade = Math.max(0, 1 - popup.age / 50);
  const pop = 1 + 0.25 * Math.max(0, 1 - popup.age / 6);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(popup.x, popup.y - popup.age * 0.6);
  ctx.scale(pop, pop);
  ctx.textBaseline = "alphabetic";
  ctx.font = `800 22px ${DISPLAY}`;
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(3, 10, 9, 0.9)";
  ctx.strokeText(popup.points, 0, 0);
  ctx.fillStyle = BRAND.gold;
  ctx.fillText(popup.points, 0, 0);
  ctx.font = `800 9px ${TEXT}`;
  ctx.fillStyle = "rgba(3, 10, 9, 0.85)";
  tracked(ctx, popup.label, 0.5, 13.7, 1.5, "center");
  ctx.fillStyle = BRAND.cream;
  tracked(ctx, popup.label, 0, 13, 1.5, "center");
  ctx.restore();
}
