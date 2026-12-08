import { COLS, ROWS } from "./rules-board";

// Everything is drawn in art units: the 1080 x 1920 frame of @baton/art, three times the
// 360 x 640 logical frame. Particles and the camera stay in logical pixels.
export const ART = 3;
export const ART_W = 1080;
export const ART_H = 1920;

export const CELL = 96;
export const GRID_X = 48;
export const GRID_Y = 312;
export const GRID_W = COLS * CELL;
export const GRID_H = ROWS * CELL;
export const GRID_BOTTOM = GRID_Y + GRID_H;

// The cabinet: side rails hold the drawer labels (left) and pulls (right).
export const RAIL = 30;
export const CAB_X = GRID_X - RAIL;
export const CAB_W = GRID_W + RAIL * 2;
export const CAB_TOP = GRID_Y - 118;
export const CAB_BOTTOM = GRID_BOTTOM + 56;
export const FLOOR_Y = CAB_BOTTOM + 34;

export const HUD_H = 186;

// The right-hand column of the office: in-tray, quarter calendar and the CEO.
export const SIDE_X = CAB_X + CAB_W;
export const SIDE_CX = (SIDE_X + ART_W) / 2;
export const TRAY_Y = 214;
export const CAL_Y = 520;
export const CEO_X = SIDE_CX - 4;
export const CEO_FEET = FLOOR_Y + 6;

/** Art coordinates of a grid point (column, row may be fractional). */
export const cellX = (col: number): number => GRID_X + col * CELL;
export const cellY = (row: number): number => GRID_Y + row * CELL;

/** Logical coordinates (for particles and camera punches) of an art point. */
export const toLogical = (v: number): number => v / ART;
