import { FP, type Couple } from "./rules-physics";

// The fixed set every player gets: box centre and top of its opening (logical pixels),
// and the air-conditioning level (negative blows left). The seed only shuffles it.
const TABLE: readonly (readonly [number, number, number])[] = [
  [92, 300, 0],
  [268, 256, 1],
  [180, 196, -2],
  [64, 384, 2],
  [296, 400, -1],
  [136, 236, 3],
  [228, 340, -3],
  [112, 184, -1],
  [248, 420, 2],
  [204, 276, 1],
  [72, 220, 0],
  [300, 212, -2],
];

export const COUPLES: readonly Couple[] = Object.freeze(
  TABLE.map(([x, top, wind]) => Object.freeze({ boxX: x * FP, boxTop: top * FP, wind })),
);

export const THROWS = COUPLES.length;

// Each throw's box also moves sideways by a fine offset the seed draws at 1/256 px, up to 24 px.
export const OFFSET_MAX = 24 * FP;
