// Direction B, "cartoon généreux". Every ramp is base / shade / deep / light:
// one flat fill, two cel-shadow tones, one highlight. Light comes from the top left.

export const INK = "#0a1c15";

export const BRAND = Object.freeze({
  forest: "#0a1c15",
  forestDeep: "#10271e",
  forestRaised: "#17372c",
  green: "#1a7343",
  mint: "#8af0b4",
  mintBright: "#b1ffce",
  baton: "#5aea98",
  cream: "#edf4eb",
  gold: "#e8bc60",
  goldLight: "#f4d589",
  white: "#ffffff",
});

const ramp = (base, shade, deep, light) => Object.freeze({ base, shade, deep, light });

export const FUR = ramp("#f28a3d", "#d96a2b", "#ad4c1d", "#ffb877");
export const FUR_CREAM = ramp("#fff4e2", "#f3d8b4", "#ddb68b", "#ffffff");
export const SUIT = ramp("#2b4170", "#213459", "#172645", "#3f5a91");
export const SHIRT = ramp("#ffffff", "#dbe8e4", "#b9ccc6", "#ffffff");
export const TIE = ramp("#2ccf78", "#1a9b57", "#147445", "#9ff5c4");
export const SHOE = ramp("#4a3226", "#35231b", "#21150f", "#8a6a57");
export const SOCK = ramp("#f2c14e", "#d59f2f", "#b07f1c", "#ffe08f");
export const SHAFT = ramp("#ffffff", "#dce7e3", "#b8c9c3", "#ffffff");
export const GRIP = ramp("#5aea98", "#2fc477", "#1a9455", "#c5ffdc");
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

export const FACE = Object.freeze({
  eye: "#1d130e",
  nose: "#1d130e",
  mouth: "#5b1a26",
  tongue: "#ff7d8e",
  tongueShade: "#e2566c",
  blush: "rgba(255, 112, 104, 0.38)",
  innerEar: "#ffd9c2",
});

export const DUCT = Object.freeze({
  wallTop: "#efdcb8",
  wall: "#fbf2df",
  wallLow: "#f3e4c4",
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
});
