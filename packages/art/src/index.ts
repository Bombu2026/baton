// @baton/art: the shared drawing kit of the four Baton Corporation games (direction B,
// "cartoon généreux"). Everything draws on a Canvas 2D context in art units: the
// 1080x1920 frame, three times the 360x640 game frame. No images, no dependencies.

export * from "./palette";
export * from "./geom";
export * from "./fonts";
export {
  at,
  burst,
  capsule,
  drawFigure,
  ellipse,
  groundShadow,
  inkText,
  inked,
  label,
  memo,
  paintSheen,
  poly,
  roundRect,
  screenScale,
  shaded,
  smoothClosed,
  sparkle,
  tone,
  toneRim,
  toon,
  type Ctx,
  type InkTextOptions,
  type Lines,
  type Part,
  type Sheen,
  type Tone,
} from "./kit";
export * from "./baton";
export * from "./ceo";
export * from "./people";
export * from "./props";
export * from "./scenes";
export * from "./hud";

/** Art units per logical game pixel: draw with ctx.scale(1 / ART_SCALE) inside a 360x640 frame. */
export const ART_SCALE = 3;
