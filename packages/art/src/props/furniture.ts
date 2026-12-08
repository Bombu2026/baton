// Office furniture props: plant, screen, forecast board, arrow sign, idea box, filing
// cabinet, clock, fan. All in art units, origin at the base or centre as documented.

import { BRAND, CABINET, CORAL, FRAME, GOLD, INK, LEAF, PANEL, PAPER, SCREEN, STEEL, WOOD, NOTE_GOLD } from "../palette";
import { at, capsule, ellipse, inked, label, roundRect, shaded, tone, toon, type Ctx } from "../kit";
import { drawBaton } from "../baton";
import type { PropPlacement } from "./paper";

const FAN_BLADE = { base: "#bdf2d3", shade: "#94dcb4", deep: "#6fc496", light: "#eafff3" } as const;

const place = (ctx: Ctx, o: PropPlacement, paint: () => void): void => at(ctx, o.x, o.y, o.angle ?? 0, o.scale ?? 1, paint);

/** Potted office plant. Origin: bottom of the pot. `sway` moves the leaves. */
export function drawPlant(ctx: Ctx, o: PropPlacement & { readonly sway?: number }): void {
  place(ctx, o, () => {
    ctx.fillStyle = "rgba(90,62,28,0.18)";
    ctx.fill(ellipse(6, 4, 54, 11));
    const sway = o.sway ?? 0;
    const leaves: readonly (readonly [number, number])[] = [[-30, -0.7], [28, 0.6], [-6, 0.05], [-34, -1.1], [34, 1.0], [10, 0.35]];
    for (const [lx, a] of leaves) {
      ctx.save();
      ctx.translate(lx * 0.4, -28);
      ctx.rotate(a + sway * 0.06);
      const leaf = new Path2D();
      leaf.moveTo(0, 0);
      leaf.bezierCurveTo(-22, -20, -16, -58, 0, -70);
      leaf.bezierCurveTo(16, -58, 22, -20, 0, 0);
      shaded(ctx, leaf, { ramp: LEAF, shade: [6, 0], light: [-4, 0] }, 9, 0);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, -52);
      ctx.stroke();
      ctx.restore();
    }
    const pot = new Path2D();
    pot.moveTo(-34, -34);
    pot.lineTo(34, -34);
    pot.lineTo(26, 6);
    pot.quadraticCurveTo(0, 12, -26, 6);
    pot.closePath();
    shaded(ctx, pot, { ramp: CORAL, shade: [10, 0], deep: [4, 0], light: [-5, 0] }, 12, 0);
    inked(ctx, roundRect(-40, -44, 80, 16, 6), CORAL.light, 6);
  });
}

export type ScreenContent = "chart" | "code" | "logo" | "off";

/** Flat monitor on a foot. Origin: bottom of the foot. */
export function drawMonitor(ctx: Ctx, o: PropPlacement & { readonly content?: ScreenContent; readonly t?: number }): void {
  place(ctx, o, () => {
    inked(ctx, roundRect(-40, -12, 80, 12, 5), STEEL.shade, 5);
    inked(ctx, roundRect(-9, -42, 18, 32, 4), STEEL.base, 5);
    const bezel = roundRect(-90, -166, 180, 126, 12);
    shaded(ctx, bezel, tone(FRAME, 6), 7, 0);
    const screen = roundRect(-78, -154, 156, 96, 6);
    ctx.fillStyle = SCREEN.base;
    ctx.fill(screen);
    ctx.save();
    ctx.clip(screen);
    const content = o.content ?? "chart";
    const t = o.t ?? 0;
    if (content === "chart") {
      ctx.strokeStyle = "rgba(138,240,180,0.18)";
      ctx.lineWidth = 2;
      for (let y = -140; y < -60; y += 16) {
        ctx.beginPath();
        ctx.moveTo(-78, y);
        ctx.lineTo(78, y);
        ctx.stroke();
      }
      ctx.strokeStyle = BRAND.baton;
      ctx.lineWidth = 6;
      ctx.lineJoin = "round";
      ctx.beginPath();
      [[-66, -72], [-40, -86], [-18, -80], [8, -110], [30, -102], [62, -138]].forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x ?? 0, y ?? 0) : ctx.lineTo(x ?? 0, y ?? 0)));
      ctx.stroke();
      ctx.fillStyle = GOLD.light;
      ctx.fill(ellipse(62, -138, 6, 6));
    } else if (content === "code") {
      const rows = [40, 70, 52, 90, 34, 64];
      rows.forEach((w, i) => {
        ctx.fillStyle = i % 3 === 1 ? GOLD.base : i % 3 === 2 ? CORAL.light : BRAND.mint;
        ctx.fillRect(-66 + (i % 2) * 12, -142 + i * 14, w, 6);
      });
      if (Math.floor(t * 2) % 2 === 0) {
        ctx.fillStyle = BRAND.mintBright;
        ctx.fillRect(-20, -58 - 14, 10, 12);
      }
    } else if (content === "logo") {
      drawBaton(ctx, { x: 0, y: -106, angle: -0.6, length: 88, line: 4 });
    }
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.moveTo(-78, -154);
    ctx.lineTo(-10, -154);
    ctx.lineTo(-60, -58);
    ctx.lineTo(-78, -58);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke(screen);
    ctx.fillStyle = BRAND.baton;
    ctx.fill(ellipse(70, -48, 4, 4));
    ctx.save();
    ctx.translate(76, -150);
    ctx.rotate(0.18);
    inked(ctx, roundRect(-16, -16, 32, 32, 2), NOTE_GOLD.base, 3);
    ctx.restore();
  });
}

/** "Q4 FORECAST" board on an easel: the only chart in the building, and it goes up. Origin: floor. */
export function drawForecastBoard(ctx: Ctx, o: PropPlacement & { readonly title?: string; readonly easel?: boolean }): void {
  place(ctx, o, () => {
    const easel = o.easel ?? true;
    const top = easel ? -330 : -170;
    if (easel) {
      ctx.lineCap = "round";
      for (const [x0, x1] of [[-70, -96], [70, 96], [0, 0]] as const) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.moveTo(x0 * 0.6, top + 40);
        ctx.lineTo(x1, 0);
        ctx.stroke();
        ctx.strokeStyle = WOOD.base;
        ctx.lineWidth = 8;
        ctx.stroke();
      }
      inked(ctx, roundRect(-120, top + 176, 240, 14, 5), WOOD.shade, 5);
    }
    ctx.save();
    ctx.translate(0, top);
    ctx.rotate(-0.03);
    ctx.fillStyle = "rgba(120,86,40,0.14)";
    ctx.fill(roundRect(-92, 10, 200, 170, 6));
    inked(ctx, roundRect(-100, 0, 200, 170, 6), PAPER.base, 6);
    ctx.strokeStyle = "rgba(10,28,21,0.15)";
    ctx.lineWidth = 2;
    for (let gy = 48; gy < 140; gy += 22) {
      ctx.beginPath();
      ctx.moveTo(-78, gy);
      ctx.lineTo(80, gy);
      ctx.stroke();
    }
    const line = new Path2D();
    [[-74, 132], [-38, 112], [-8, 122], [28, 82], [60, 50]].forEach(([px, py], i) => (i === 0 ? line.moveTo(px ?? 0, py ?? 0) : line.lineTo(px ?? 0, py ?? 0)));
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 12;
    ctx.stroke(line);
    ctx.strokeStyle = BRAND.baton;
    ctx.lineWidth = 6;
    ctx.stroke(line);
    const head = new Path2D();
    head.moveTo(76, 32);
    head.lineTo(46, 42);
    head.lineTo(68, 64);
    head.closePath();
    inked(ctx, head, BRAND.baton, 4);
    label(ctx, o.title ?? "Q4 FORECAST", -80, 30, { size: 20, color: INK, align: "left", tracking: 2 });
    for (const [tx, a] of [[-106, -0.6], [106, 0.6]] as const) {
      ctx.save();
      ctx.translate(tx, -4);
      ctx.rotate(a);
      ctx.fillStyle = "rgba(255,244,205,0.9)";
      ctx.fillRect(-20, -8, 40, 16);
      ctx.restore();
    }
    ctx.restore();
  });
}

/** Exit-style green sign with an arrow. Origin: top-left corner. `dir`: 1 right, -1 left. */
export function drawArrowSign(ctx: Ctx, o: PropPlacement & { readonly lines?: readonly string[]; readonly dir?: 1 | -1 }): void {
  place(ctx, o, () => {
    const lines = o.lines ?? ["EXECUTIVE", "SHORTCUT"];
    const dir = o.dir ?? 1;
    ctx.font = "800 25px Manrope, sans-serif";
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width + l.length * 2));
    const W = Math.max(286, textW + 134);
    inked(ctx, roundRect(-6, 8, W + 6, 92, 16), "rgba(10,28,21,0.18)", 0);
    const plate = roundRect(0, 0, W, 92, 16);
    shaded(ctx, plate, { ramp: PANEL, shade: [0, 8], deep: [0, 3], light: [0, 4] }, 6, 0);
    ctx.strokeStyle = BRAND.mint;
    ctx.lineWidth = 3;
    ctx.stroke(roundRect(9, 9, W - 18, 74, 10));
    const tx = dir > 0 ? 26 : 96;
    lines.forEach((l, i) => label(ctx, l, tx, 41 + i * 30 - (lines.length - 2) * 15, { size: 25, color: BRAND.cream, align: "left", tracking: 2 }));
    const ax = dir > 0 ? W - 50 : 50;
    const arrow = new Path2D();
    arrow.moveTo(ax - 30 * dir, 34);
    arrow.lineTo(ax + 2 * dir, 34);
    arrow.lineTo(ax + 2 * dir, 22);
    arrow.lineTo(ax + 30 * dir, 46);
    arrow.lineTo(ax + 2 * dir, 70);
    arrow.lineTo(ax + 2 * dir, 58);
    arrow.lineTo(ax - 30 * dir, 58);
    arrow.closePath();
    inked(ctx, arrow, BRAND.mint, 4);
  });
}

export interface IdeaBoxOptions extends PropPlacement {
  /** Angle of a baton planted in the slot, or null. */
  readonly planted?: number | null;
  /** 0..1 wobble after a hit. */
  readonly wobble?: number;
}

export const IDEA_BOX = Object.freeze({ width: 220, height: 170, slotWidth: 120, slotHeight: 18, slotY: -150 });

/** Where the slot opening sits relative to the box origin (bottom centre), scaled. */
export function ideaBoxSlot(o: PropPlacement): { x: number; y: number; w: number; h: number } {
  const s = o.scale ?? 1;
  return { x: o.x - (IDEA_BOX.slotWidth / 2) * s, y: o.y + (IDEA_BOX.slotY - IDEA_BOX.slotHeight / 2) * s, w: IDEA_BOX.slotWidth * s, h: IDEA_BOX.slotHeight * s };
}

/** Suggestion box seen from the front, slot on the top face. Origin: bottom centre. */
export function drawIdeaBox(ctx: Ctx, o: IdeaBoxOptions): void {
  const wob = Math.sin((o.wobble ?? 0) * 18) * (o.wobble ?? 0) * 0.06;
  place(ctx, { ...o, angle: (o.angle ?? 0) + wob }, () => {
    const W = IDEA_BOX.width;
    const H = IDEA_BOX.height;
    ctx.fillStyle = "rgba(90,62,28,0.2)";
    ctx.fill(ellipse(0, 4, W * 0.58, 16));
    const top = new Path2D();
    top.moveTo(-W / 2, -H + 10);
    top.lineTo(-W / 2 + 22, -H - 26);
    top.lineTo(W / 2 - 22, -H - 26);
    top.lineTo(W / 2, -H + 10);
    top.closePath();
    shaded(ctx, top, { ramp: PANEL, shade: [0, 0], light: [0, 6] }, 8, 0);
    const front = roundRect(-W / 2, -H + 10, W, H - 10, 10);
    shaded(ctx, front, { ramp: PANEL, shade: [12, 10], deep: [4, 3], light: [-6, -6] }, 8, 0);
    const slot = roundRect(-IDEA_BOX.slotWidth / 2, IDEA_BOX.slotY - IDEA_BOX.slotHeight / 2, IDEA_BOX.slotWidth, IDEA_BOX.slotHeight, 9);
    inked(ctx, slot, "#0d2a1f", 4);
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(-IDEA_BOX.slotWidth / 2 + 10, IDEA_BOX.slotY + IDEA_BOX.slotHeight / 2 - 4, IDEA_BOX.slotWidth - 20, 3);
    const plate = roundRect(-74, -H + 44, 148, 50, 8);
    shaded(ctx, plate, tone(FRAME, 4), 5, 0);
    label(ctx, "IDEAS", 0, -H + 80, { size: 30, color: PANEL.deep, tracking: 4 });
    inked(ctx, roundRect(-14, -48, 28, 26, 5), GOLD.base, 4);
    inked(ctx, ellipse(0, -38, 4, 4), INK, 0);
    ctx.fillRect(-1.5, -38, 3, 9);
    for (const sx of [-W / 2 + 14, W / 2 - 14]) {
      inked(ctx, ellipse(sx, -H + 26, 4.5, 4.5), GOLD.base, 2.5);
      inked(ctx, ellipse(sx, -18, 4.5, 4.5), GOLD.base, 2.5);
    }
    if (o.planted !== undefined && o.planted !== null) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-W, -H * 3, W * 2, H * 3 + IDEA_BOX.slotY);
      ctx.clip();
      drawBaton(ctx, { x: 0, y: IDEA_BOX.slotY + 4, angle: -Math.PI / 2 + o.planted, length: 150, pivot: "center", line: 7 });
      ctx.restore();
    }
  });
}

/** Four-drawer filing cabinet. Origin: bottom centre. `open` pulls one drawer out (0..1). */
export function drawFilingCabinet(ctx: Ctx, o: PropPlacement & { readonly open?: number; readonly labels?: readonly string[] }): void {
  place(ctx, o, () => {
    const W = 150;
    const H = 330;
    ctx.fillStyle = "rgba(90,62,28,0.2)";
    ctx.fill(ellipse(4, 4, W * 0.62, 14));
    const body = roundRect(-W / 2, -H, W, H, 8);
    shaded(ctx, body, { ramp: CABINET, shade: [10, 0], deep: [4, 0], light: [-6, 0] }, 8, 0);
    const labels = o.labels ?? ["A-F", "G-L", "M-R", "S-Z"];
    const dh = (H - 24) / 4;
    for (let i = 0; i < 4; i++) {
      const y = -H + 12 + i * dh;
      const out = i === 1 ? (o.open ?? 0) * 40 : 0;
      const drawer = roundRect(-W / 2 + 10 - out * 0.2, y + 4 + out * 0.15, W - 20 + out * 0.4, dh - 8, 6);
      shaded(ctx, drawer, { ramp: CABINET, shade: [0, 6], light: [0, 3] }, 5, 0);
      inked(ctx, roundRect(-26, y + 14, 52, 18, 3), PAPER.base, 3);
      label(ctx, labels[i] ?? "", 0, y + 28, { size: 13, color: INK, tracking: 1 });
      const handle = capsule(-22, y + 48, 22, y + 48, 6);
      shaded(ctx, handle, tone(STEEL, 2), 4, 0);
      if (out > 4) {
        ctx.fillStyle = PAPER.base;
        for (let k = 0; k < 4; k++) inked(ctx, roundRect(-W / 2 + 20 + k * 26, y - 8 - (k % 2) * 6, 24, 20, 2), k % 2 ? NOTE_GOLD.light : PAPER.base, 3);
      }
    }
  });
}

/** Wall clock with a gold rim and the time set by `hours` (fractional, 0..12). Origin: centre. */
export function drawClock(ctx: Ctx, o: PropPlacement & { readonly hours?: number }): void {
  place(ctx, o, () => {
    const R = 60;
    ctx.fillStyle = "rgba(90,62,28,0.16)";
    ctx.fill(ellipse(6, 8, R, R));
    shaded(ctx, ellipse(0, 0, R, R), { ramp: GOLD, shade: [6, 8], deep: [2, 3], light: [3, 4] }, 7, 0);
    shaded(ctx, ellipse(0, 0, R - 12, R - 12), { ramp: PAPER, shade: [-3, -4], light: [2, 3] }, 4, 0);
    ctx.strokeStyle = INK;
    ctx.lineCap = "round";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r0 = i % 3 === 0 ? R - 26 : R - 21;
      ctx.lineWidth = i % 3 === 0 ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * (R - 17), Math.sin(a) * (R - 17));
      ctx.stroke();
    }
    drawBaton(ctx, { x: 0, y: 16, angle: -0.5, length: 30, detail: "simple", line: 2 });
    const hours = o.hours ?? 10.15;
    const hA = (hours / 12) * Math.PI * 2 - Math.PI / 2;
    const mA = ((hours % 1) * Math.PI * 2) - Math.PI / 2;
    for (const [a, len, w] of [[hA, 26, 7], [mA, 38, 5]] as const) {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.strokeStyle = CORAL.base;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(mA + 2.4) * 40, Math.sin(mA + 2.4) * 40);
    ctx.stroke();
    inked(ctx, ellipse(0, 0, 6, 6), GOLD.base, 3);
  });
}

/** Standing fan. `spin` is the blade angle, `blur` 0..1 its speed. Origin: floor. */
export function drawFan(ctx: Ctx, o: PropPlacement & { readonly spin?: number; readonly blur?: number }): void {
  place(ctx, o, () => {
    inked(ctx, ellipse(0, -8, 56, 14), STEEL.shade, 6);
    const pole = capsule(0, -10, 0, -170, 8);
    shaded(ctx, pole, tone(STEEL, 3), 6, 0);
    const cy = -230;
    const R = 78;
    const blur = Math.max(0, Math.min(1, o.blur ?? 0));
    shaded(ctx, ellipse(0, cy, R + 6, R + 6), { ramp: PANEL, shade: [6, 8], light: [3, 3] }, 7, 0);
    ctx.fillStyle = "#e9f7ef";
    ctx.fill(ellipse(0, cy, R - 4, R - 4));
    const spin = o.spin ?? 0;
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * Math.PI * 2) / 3;
      const blade = new Path2D();
      blade.moveTo(0, cy);
      blade.bezierCurveTo(Math.cos(a - 0.5) * R * 0.9, cy + Math.sin(a - 0.5) * R * 0.9, Math.cos(a + 0.2) * R * 0.95, cy + Math.sin(a + 0.2) * R * 0.95, Math.cos(a + 0.35) * R * 0.5, cy + Math.sin(a + 0.35) * R * 0.5);
      blade.closePath();
      ctx.globalAlpha = 1 - blur * 0.75;
      toon(ctx, blade, tone(FAN_BLADE, 6));
      ctx.globalAlpha = 1;
    }
    if (blur > 0) {
      ctx.fillStyle = `rgba(189,242,211,${blur * 0.5})`;
      ctx.fill(ellipse(0, cy, R * 0.92, R * 0.92));
      ctx.strokeStyle = `rgba(255,255,255,${blur * 0.8})`;
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, cy, R * (0.45 + i * 0.16), spin + i, spin + i + 1.4);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 16, cy + Math.sin(a) * 16);
      ctx.lineTo(Math.cos(a) * (R + 2), cy + Math.sin(a) * (R + 2));
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    ctx.stroke(ellipse(0, cy, R * 0.55, R * 0.55));
    inked(ctx, ellipse(0, cy, 16, 16), GOLD.base, 5);
    inked(ctx, ellipse(0, cy, 6, 6), BRAND.cream, 3);
  });
}
