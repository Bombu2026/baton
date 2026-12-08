// The air duct is a one-point-perspective box in the 1080x1920 art frame
// (the 360x640 game frame at x3). Pure numbers, no drawing.

const W = 1080;
const H = 1920;
const CEIL = 192;
const FLOOR = 1776;
const DEPTH = 0.9;
const VP: readonly [number, number] = [W / 2, (CEIL + FLOOR) / 2];

/** Projects a front-plane point onto the back wall. */
export function ductBack(x: number, y: number): [number, number] {
  return [VP[0] + (x - VP[0]) * DEPTH, VP[1] + (y - VP[1]) * DEPTH];
}

export const DUCT = Object.freeze({
  W,
  H,
  CEIL,
  FLOOR,
  DEPTH,
  VP,
  BACK_CEIL: VP[1] + (CEIL - VP[1]) * DEPTH,
  BACK_FLOOR: VP[1] + (FLOOR - VP[1]) * DEPTH,
});
