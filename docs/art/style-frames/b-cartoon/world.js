// World geometry shared by the scene modules. The game runs in a 360x640 logic frame;
// this style frame renders it at x3. The duct is a one-point-perspective box.

export const SCALE = 3;
export const W = 360 * SCALE;
export const H = 640 * SCALE;
export const CEIL = 64 * SCALE;
export const FLOOR = 592 * SCALE;
export const VP = Object.freeze([W / 2, (CEIL + FLOOR) / 2]);
export const DEPTH = 0.9;

/** Projects a front-plane point onto the back wall. @returns {[number, number]} */
export function back(x, y) {
  return [VP[0] + (x - VP[0]) * DEPTH, VP[1] + (y - VP[1]) * DEPTH];
}

export const BACK_CEIL = back(0, CEIL)[1];
export const BACK_FLOOR = back(0, FLOOR)[1];

