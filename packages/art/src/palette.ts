// Direction B, "cartoon généreux". Every ramp is base / shade / deep / light:
// one flat fill, two cel-shadow tones, one highlight. Light comes from the top left.

export interface Ramp {
  readonly base: string;
  readonly shade: string;
  readonly deep: string;
  readonly light: string;
}

const ramp = (base: string, shade: string, deep: string, light: string): Ramp => Object.freeze({ base, shade, deep, light });

export const INK = "#0a1c15";

export const BRAND = Object.freeze({
  forest: "#0a1c15",
  forestDeep: "#10271e",
  forestRaised: "#17372c",
  forestLift: "#24503f",
  green: "#1a7343",
  mint: "#8af0b4",
  mintBright: "#b1ffce",
  baton: "#5aea98",
  cream: "#edf4eb",
  gold: "#e8bc60",
  goldLight: "#f4d589",
  white: "#ffffff",
});

/** The baton itself: glossy white shaft, pastel mint sleeve and side handle (brand reference). */
export const SHAFT = ramp("#f4f7f6", "#d9e3df", "#bccbc5", "#ffffff");
export const SLEEVE = ramp("#7fd3a4", "#5fb886", "#46986b", "#b8eecf");

export const FUR = ramp("#ee8a3e", "#d46c2c", "#aa4f1e", "#ffb877");
export const FUR_CREAM = ramp("#fff5e4", "#f2d9b6", "#dcb88d", "#ffffff");
export const SUIT = ramp("#2b4170", "#213459", "#172645", "#3f5a91");
export const SHIRT = ramp("#ffffff", "#dbe8e4", "#b9ccc6", "#ffffff");
export const TIE = ramp("#2ccf78", "#1a9b57", "#147445", "#9ff5c4");
export const SHOE = ramp("#4a3226", "#35231b", "#21150f", "#8a6a57");
export const SOCK = ramp("#f2c14e", "#d59f2f", "#b07f1c", "#ffe08f");
export const GOLD = ramp("#f2c14e", "#d8a032", "#b07c1b", "#fff0b8");
export const PANEL = ramp("#2fae6c", "#22915a", "#187246", "#6fdc9e");
export const FRAME = ramp("#fff6df", "#ecdcb4", "#d3bd8c", "#ffffff");
export const CORAL = ramp("#ff7d66", "#e85c4a", "#c4433a", "#ffb4a3");
export const PAPER = ramp("#fffdf6", "#ebe6d6", "#d2cab2", "#ffffff");
export const NOTE_GOLD = ramp("#ffe27a", "#f2c94f", "#d9a937", "#fff4c2");
export const NOTE_MINT = ramp("#b9f6d2", "#8fe3b4", "#6bc996", "#e8fff1");
export const NOTE_CORAL = ramp("#ffc2ae", "#f6a088", "#e07f68", "#ffe3d9");
export const BILL = ramp("#d8f7e2", "#b4e8c8", "#8fd1ab", "#f4fff8");
export const DUST = ramp("#b9b4c4", "#9c97ab", "#7d788f", "#dcd8e6");
export const LEAF = ramp("#4cc985", "#2fa868", "#1f8450", "#9ff0c2");
export const STEEL = ramp("#cfd8d6", "#aebbb8", "#8d9c99", "#f1f6f5");
export const WOOD = ramp("#d79a5c", "#bb7c43", "#955c2c", "#f2c08a");
export const SCREEN = ramp("#1d3b47", "#16303a", "#10242c", "#3c6b78");
export const SKY = ramp("#9fd9f2", "#7cc6e6", "#5aaed3", "#d8f2fb");
export const TRACK = ramp("#e8785a", "#cf6247", "#a94a35", "#f6a184");
export const GRASS = ramp("#7fcf6a", "#5fb24f", "#46913b", "#b6ec98");
export const CABINET = ramp("#d9e6df", "#bfd1c8", "#9fb7ab", "#f3faf6");

export const FACE = Object.freeze({
  eye: "#1d130e",
  iris: "#6a3a22",
  nose: "#1d130e",
  mouth: "#5b1a26",
  tongue: "#ff7d8e",
  tongueShade: "#e2566c",
  blush: "rgba(255, 112, 104, 0.38)",
  innerEar: "#ffe6cf",
  white: "#ffffff",
});

/** Skin tones for the staff, light to deep. */
export const SKIN = Object.freeze({
  porcelain: ramp("#ffe1cf", "#f4c3aa", "#dda088", "#fff1e8"),
  sand: ramp("#f3c79c", "#dfa877", "#c2875a", "#ffe2c2"),
  olive: ramp("#d9a273", "#bf8558", "#9d6841", "#efc39c"),
  umber: ramp("#a86b43", "#8c5433", "#6d3f25", "#c98d63"),
  ebony: ramp("#6f4329", "#58331f", "#402416", "#8e5b3d"),
});

export const HAIR = Object.freeze({
  ink: ramp("#2b2431", "#1d1822", "#120f16", "#5a4f63"),
  chestnut: ramp("#6a3f26", "#52301c", "#3a2113", "#9a6a48"),
  copper: ramp("#e0703a", "#c4562a", "#9c411f", "#ffa57a"),
  silver: ramp("#e3e1e6", "#c6c2cc", "#a5a0ad", "#ffffff"),
  black: ramp("#1f1a1c", "#141012", "#0b0809", "#4a4045"),
});

export const CLOTH = Object.freeze({
  mintHoodie: ramp("#8fe0b0", "#68c792", "#4aa874", "#c8f6da"),
  mustard: ramp("#f0b93f", "#d39a27", "#ad7a16", "#ffdc8a"),
  coral: ramp("#ff8a6e", "#e86a52", "#c4503e", "#ffbca9"),
  denim: ramp("#5577b0", "#405f94", "#2f4877", "#7e9fd2"),
  khaki: ramp("#cdb486", "#b39a6a", "#937c4f", "#e9d6ad"),
  charcoal: ramp("#4a4f5c", "#3a3e49", "#2a2d36", "#6d7383"),
  cream: ramp("#fbf1dc", "#ead8b4", "#d2bc92", "#ffffff"),
  plum: ramp("#8b5a9e", "#704682", "#553363", "#b48ac4"),
  teal: ramp("#3fa6a0", "#2e8a85", "#226c68", "#7fd3cd"),
  visor: ramp("#5fd08e", "#3fb06f", "#2a8a53", "#b0f2cb"),
  white: SHIRT,
  navy: SUIT,
  shoeDark: SHOE,
  sneaker: ramp("#ffffff", "#dfe6ea", "#c0ccd3", "#ffffff"),
});

/** Air duct, open space and HR walls: warm creams with mint and gold accents. */
export const ROOM = Object.freeze({
  wallTop: "#efdcb8",
  wall: "#fbf2df",
  wallLow: "#f3e4c4",
  wallWarm: "#f8e6c6",
  wallCool: "#eef2e2",
  seam: "#e6d1a7",
  seamLight: "#fffbf2",
  rivet: "#dcc290",
  ceiling: "#9fd8bd",
  ceilingDeep: "#7cc2a3",
  floor: "#b9e6cf",
  floorFront: "#9fd8bd",
  lip: "#fff8e8",
  band: "#10271e",
  bandPattern: "#17372c",
  glow: "#fff3c4",
  warmShadow: "rgba(120,86,40,0.16)",
  inkShadow: "rgba(10,28,21,0.16)",
  carpet: "#7ec4a6",
  carpetDeep: "#62a98b",
});
