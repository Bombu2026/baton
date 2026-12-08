import { whenFontsReady } from "./fonts";
import { createHeliArt, type HeliFrame } from "./scene";
import { DEPTH, PLAYER_X, WALL_WIDTH, type WallState } from "./world";

const SCALE = 3;
const FAN = { x: 326, y: 262, r: 60 } as const;

// The imposed moment: wall 08 just cleared dead centre, wall 09 ahead, the CEO lined up with its slot.
const MOMENT: HeliFrame = {
  scroll: 0,
  time: 0.4,
  playerY: 318,
  pose: "fly",
  rotorAngle: 0.35,
  spin: 1,
  walls: [
    { x: -11, gapTop: 280, gapBottom: 456, passed: true, label: "08" },
    { x: 205, gapTop: 228, gapBottom: 396, passed: false, label: "09" },
  ],
  fan: FAN,
  fanRotation: 0.3,
  bills: [
    { x: 62, y: 318, angle: -0.5, fold: 0.6 },
    { x: 44, y: 352, angle: 0.8, fold: -0.5 },
    { x: 70, y: 376, angle: 1.5, fold: 0.4 },
    { x: 24, y: 300, angle: 2.4, fold: -0.3 },
  ],
  foregroundBills: [
    { x: 30, y: 556, angle: -0.5, size: 1 },
    { x: 336, y: 112, angle: 0.35, size: 0.73 },
  ],
  stencil: { text: "TREASURY  →", at: { x: 74, y: 512 } },
  lamp: { x: 128, y: 150 },
  hud: { score: 120, passes: 8, total: 48, seconds: 61 },
  popup: { points: "+15", label: "CENTERED", x: 104, y: 226, age: 4 },
};

// Live preview (index.html?live): the same moment set in motion, to check parallax and frame cost.
const SPACING = 216;
const SPEED = 120;
const CENTERS = [368, 312, 268, 340, 404, 300] as const;
const FAN_MARGIN = 72;
const FAN_SPAN = 504;

function liveWalls(scroll: number): readonly WallState[] {
  const first = Math.floor(scroll / SPACING) - 1;
  return [0, 1, 2].map((i) => {
    const k = first + i;
    const centre = CENTERS[((k % CENTERS.length) + CENTERS.length) % CENTERS.length] ?? 320;
    const x = -11 + k * SPACING - scroll;
    return { x, gapTop: centre - 84, gapBottom: centre + 84, passed: x + WALL_WIDTH < PLAYER_X - 14, label: String(8 + k).padStart(2, "0") };
  });
}

function liveFrame(t: number): HeliFrame {
  const scroll = t * SPEED;
  const travelled = FAN.x + FAN_MARGIN - scroll * DEPTH;
  const fanX = (((travelled % FAN_SPAN) + FAN_SPAN) % FAN_SPAN) - FAN_MARGIN;
  return {
    ...MOMENT,
    scroll,
    time: t,
    playerY: 318 + Math.sin(t * 1.7) * 26,
    rotorAngle: t * 26,
    walls: liveWalls(scroll),
    fan: { ...FAN, x: fanX },
    fanRotation: t * 2.2,
    bills: [],
    foregroundBills: [{ x: ((30 - t * 160) % 420) + 400, y: 556, angle: -0.5 + t, size: 1 }],
    stencil: null,
    popup: null,
  };
}

const canvas = document.querySelector<HTMLCanvasElement>("#frame");
const ctx = canvas?.getContext("2d");
if (ctx) {
  void whenFontsReady().then(() => {
    const art = createHeliArt(SCALE, FAN);
    if (!location.search.includes("live")) {
      art.draw(ctx, MOMENT);
      return;
    }
    const start = performance.now();
    const loop = (now: number): void => {
      art.draw(ctx, liveFrame((now - start) / 1000));
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}
