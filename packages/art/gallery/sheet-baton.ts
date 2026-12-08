// Baton reference sheet: the object large with its proportions, then every view and small sizes.

import { BRAND, INK, SKIN } from "../src/palette";
import { label } from "../src/kit";
import {
  BATON_PROPORTIONS,
  batonPoint,
  drawBaton,
  drawBatonCells,
  drawBatonHeld,
  drawBatonLying,
  drawBatonRotor,
  drawBatonSpin,
  pieceCells,
} from "../src/baton";
import { caption, dimension, divider, note, panel, paper, title, type Sheet } from "./sheet-kit";

const W = 2400;
const H = 2000;

function hero(ctx: CanvasRenderingContext2D): void {
  const length = 820;
  const angle = Math.atan2(375, 250);
  const o = { x: 520, y: 640, angle, length } as const;
  drawBaton(ctx, o);
  const tip = batonPoint("tip", o);
  const junction = batonPoint("junction", o);
  const butt = batonPoint("butt", o);
  const hub = batonPoint("hub", o);
  const knob = batonPoint("knob", o);
  dimension(ctx, tip[0], tip[1], junction[0], junction[1], `${Math.round(BATON_PROPORTIONS.white * 100)} % WHITE`, 120);
  dimension(ctx, junction[0], junction[1], butt[0], butt[1], `${Math.round(BATON_PROPORTIONS.sleeve * 100)} % MINT`, 120);
  dimension(ctx, hub[0], hub[1], knob[0], knob[1], "HANDLE 1/4", -70);

  const x = 1040;
  let y = 300;
  caption(ctx, "PROPORTIONS", x + 90, y);
  const lines = [
    "Straight cylinder, diameter 11 % of the length.",
    "Upper 57 %: white, glossy, rounded flat tip.",
    "Lower 43 %: pastel mint sleeve (#7fd3a4),",
    "a T-fitting, then a flared end cap.",
    "Side handle: leaves the sleeve just under the",
    "white/mint junction, at a right angle.",
    "Length 1/4 of the baton, 5 rings, round flared knob.",
    "Light from the top left: two shadow tones,",
    "one highlight, a gloss streak on each tube.",
  ];
  y += 46;
  for (const line of lines) {
    note(ctx, line, x, y, 24);
    y += 36;
  }
}

function views(ctx: CanvasRenderingContext2D, y0: number): void {
  panel(ctx, 40, y0, W - 80, 560);
  const cy = y0 + 280;
  caption(ctx, "HELD", 250, y0 + 520);
  drawBatonHeld(ctx, { x: 250, y: cy + 30, angle: Math.atan2(375, 250), length: 300, hand: SKIN.sand });

  caption(ctx, "THROWN, SPINNING", 640, y0 + 520);
  drawBatonSpin(ctx, { x: 640, y: cy, angle: -0.5, length: 280, spin: 30 });

  caption(ctx, "ROTOR", 1060, y0 + 520);
  const rotor = { x: 1060, y: cy - 70, length: 300, spinAngle: 0.5, k: 0.26, blur: 1, withHandle: true } as const;
  drawBatonRotor(ctx, { ...rotor, layer: "back" });
  drawBatonRotor(ctx, { ...rotor, layer: "front" });

  caption(ctx, "LYING", 1450, y0 + 520);
  drawBatonLying(ctx, { x: 1450, y: cy + 110, length: 300 });

  caption(ctx, "GRID PIECES", 1960, y0 + 520);
  const size = 46;
  const pieces: [string, number, number, number][] = [
    ["shaft-2", 0, 1720, y0 + 60],
    ["shaft-3", 1, 1720, y0 + 150],
    ["shaft-4", 0, 1720, y0 + 330],
    ["tonfa-short", 0, 1900, y0 + 50],
    ["tonfa-short-mirror", 2, 1900, y0 + 170],
    ["tonfa-long", 0, 2040, y0 + 290],
    ["tonfa-long-mirror", 1, 2120, y0 + 40],
  ];
  for (const [name, turns, x, y] of pieces) drawBatonCells(ctx, pieceCells(name, turns), { x, y, size });
}

function smallSizes(ctx: CanvasRenderingContext2D, y0: number): void {
  panel(ctx, 40, y0, 1140, 300);
  panel(ctx, 1220, y0, 1140, 300, BRAND.forestDeep);
  const sizes = [160, 96, 64, 48, 32, 24];
  for (const [i, dark] of [[0, false], [1, true]] as const) {
    let x = 110 + i * 1180;
    for (const s of sizes) {
      drawBaton(ctx, { x: x + s / 2, y: y0 + 140, angle: Math.atan2(375, 250), length: s });
      label(ctx, `${s} px`, x + s / 2, y0 + 270, { size: 20, color: dark ? BRAND.cream : INK, weight: 800 });
      x += Math.max(s * 0.75, 60) + 70;
    }
  }
}

export const batonSheet: Sheet = {
  w: W,
  h: H,
  draw(ctx) {
    paper(ctx, W, H);
    title(ctx, "THE BATON", "One reference drawing, every view derives from it. Brand reference: baton_wifout_bg.png.");
    hero(ctx);
    divider(ctx, 60, 1110, W - 60, 1110);
    views(ctx, 1140);
    smallSizes(ctx, 1680);
  },
};
