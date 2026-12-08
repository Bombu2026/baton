import type { Pt } from "./canvas";

// Logical frame shared with the game rules (packages/games/src/helicopter-money/rules-world.ts).
export const VIEW = { width: 360, height: 640, ceiling: 64, floor: 592 } as const;
export const PLAYER_X = 100;
export const WALL_WIDTH = 52;

// One-point perspective: the cutaway duct recedes towards VP, the back wall sits at DEPTH.
export const VP: Pt = { x: 180, y: 330 };
export const DEPTH = 0.84;

export const depthScale = (z: number): number => 1 - z * (1 - DEPTH);

export function project(x: number, y: number, z: number): Pt {
  const s = depthScale(z);
  return { x: VP.x + (x - VP.x) * s, y: VP.y + (y - VP.y) * s };
}

export const BACK_TOP = project(0, VIEW.ceiling, 1).y;
export const BACK_BOTTOM = project(0, VIEW.floor, 1).y;

// A point painted on the back wall scrolls slower than the play plane: that is the parallax.
export const backWallX = (wallX: number, scroll: number): number => VP.x + (wallX - scroll - VP.x) * DEPTH;

export interface WallState {
  readonly x: number;
  readonly gapTop: number;
  readonly gapBottom: number;
  readonly passed: boolean;
  readonly label: string;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export function wallBlocks(wall: WallState): readonly Rect[] {
  return [
    { x: wall.x, y: VIEW.ceiling, w: WALL_WIDTH, h: wall.gapTop - VIEW.ceiling },
    { x: wall.x, y: wall.gapBottom, w: WALL_WIDTH, h: VIEW.floor - wall.gapBottom },
  ];
}

export interface Fan {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}
