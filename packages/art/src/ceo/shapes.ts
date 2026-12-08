// Static outlines of the CEO, built once. Figure space: origin at the torso centre,
// facing right, about 300 units from ear tips to shoes. Head space: origin near the eyes.

import { memo, smoothClosed } from "../kit";

export const torsoPath = memo(() => {
  const p = new Path2D();
  p.moveTo(-34, -40);
  p.bezierCurveTo(-16, -49, 22, -49, 38, -40);
  p.bezierCurveTo(51, -32, 57, -8, 55, 16);
  p.bezierCurveTo(53, 37, 36, 49, 2, 49);
  p.bezierCurveTo(-34, 49, -53, 37, -53, 14);
  p.bezierCurveTo(-53, -10, -48, -32, -34, -40);
  p.closePath();
  return p;
});

export const headPath = memo(() => {
  const p = new Path2D();
  p.moveTo(4, -63);
  p.bezierCurveTo(34, -64, 58, -46, 64, -14);
  p.bezierCurveTo(68, 8, 60, 32, 46, 46);
  p.bezierCurveTo(32, 60, 8, 66, -14, 62);
  p.quadraticCurveTo(-24, 70, -38, 72);
  p.quadraticCurveTo(-37, 64, -43, 59);
  p.quadraticCurveTo(-56, 64, -68, 62);
  p.quadraticCurveTo(-62, 54, -64, 47);
  p.quadraticCurveTo(-76, 45, -86, 38);
  p.quadraticCurveTo(-75, 30, -73, 22);
  p.bezierCurveTo(-82, -6, -66, -42, -42, -56);
  p.bezierCurveTo(-34, -60, -27, -62, -21, -63);
  p.quadraticCurveTo(-18, -73, -7, -80);
  p.quadraticCurveTo(-10, -71, -6, -65);
  p.quadraticCurveTo(0, -73, 11, -75);
  p.quadraticCurveTo(5, -69, 4, -63);
  p.closePath();
  return p;
});

/** Cream lower face (urajiro): cheeks, chin and throat, rising toward the muzzle. */
export const maskPath = memo(() => {
  const p = new Path2D();
  p.moveTo(-92, 46);
  p.bezierCurveTo(-66, 26, -40, 20, -22, 28);
  p.bezierCurveTo(-12, 14, 4, 6, 22, 4);
  p.bezierCurveTo(40, 0, 60, 2, 74, 8);
  p.lineTo(82, 96);
  p.lineTo(-92, 96);
  p.closePath();
  return p;
});

export const muzzlePath = memo(() => {
  const p = new Path2D();
  p.moveTo(30, 6);
  p.bezierCurveTo(36, -14, 62, -20, 82, -16);
  p.bezierCurveTo(100, -12, 106, 6, 96, 20);
  p.bezierCurveTo(86, 32, 56, 36, 40, 29);
  p.bezierCurveTo(30, 24, 28, 14, 30, 6);
  p.closePath();
  return p;
});

export const nosePath = memo(() => {
  const p = new Path2D();
  p.moveTo(84, -15);
  p.bezierCurveTo(94, -18, 104, -12, 102, -5);
  p.bezierCurveTo(100, 3, 93, 7, 89, 7);
  p.bezierCurveTo(83, 6, 79, -3, 80, -9);
  p.bezierCurveTo(80, -12, 82, -14, 84, -15);
  p.closePath();
  return p;
});

export const earPath = memo(() => {
  const p = new Path2D();
  p.moveTo(-25, 2);
  p.bezierCurveTo(-24, -24, -13, -50, -2, -63);
  p.bezierCurveTo(3, -68, 10, -65, 12, -58);
  p.bezierCurveTo(19, -38, 23, -16, 25, 2);
  p.closePath();
  return p;
});

export const innerEarPath = memo(() => {
  const p = new Path2D();
  p.moveTo(-13, -2);
  p.bezierCurveTo(-12, -20, -6, -38, 1, -50);
  p.bezierCurveTo(7, -36, 12, -18, 13, -2);
  p.closePath();
  return p;
});

/** Shiba curl: tail rolled over the back. */
export const tailPath = memo(() =>
  smoothClosed([
    [6, 8], [-8, 16], [-28, 14], [-44, 0], [-48, -20], [-40, -38], [-22, -46], [-6, -42], [2, -32],
    [-6, -26], [-16, -30], [-12, -18], [0, -10],
  ]),
);

export const shoePath = memo(() => smoothClosed([[-13, 30], [-14, 47], [-2, 55], [20, 54], [35, 47], [32, 35], [14, 30]]));

export const knotPath = memo(() => {
  const p = new Path2D();
  p.moveTo(-8, -7);
  p.lineTo(8, -7);
  p.lineTo(5, 6);
  p.lineTo(-5, 6);
  p.closePath();
  return p;
});

/** Shirt V, lapels and the jacket opening, in torso space. */
export const shirtPath = memo(() => {
  const p = new Path2D();
  p.moveTo(-14, -50);
  p.lineTo(28, -50);
  p.lineTo(10, -6);
  p.closePath();
  return p;
});

export const lapelNearPath = memo(() => {
  const p = new Path2D();
  p.moveTo(-14, -50);
  p.lineTo(10, -6);
  p.lineTo(-6, -10);
  p.lineTo(-24, -36);
  p.closePath();
  return p;
});

export const lapelFarPath = memo(() => {
  const p = new Path2D();
  p.moveTo(28, -50);
  p.lineTo(10, -6);
  p.lineTo(24, -12);
  p.lineTo(37, -40);
  p.closePath();
  return p;
});
