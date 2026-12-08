import { shuffle, type RngState } from "@baton/engine";

export const SHAFT_2 = 0;
export const SHAFT_3 = 1;
export const SHAFT_4 = 2;
export const TONFA_SHORT = 3;
export const TONFA_SHORT_MIRROR = 4;
export const TONFA_LONG = 5;
export const TONFA_LONG_MIRROR = 6;
export const PIECE_KINDS = 7;

export const PIECE_NAMES: readonly string[] = Object.freeze([
  "shaft-2",
  "shaft-3",
  "shaft-4",
  "tonfa-short",
  "tonfa-short-mirror",
  "tonfa-long",
  "tonfa-long-mirror",
]);

export const BAG: readonly number[] = Object.freeze([
  SHAFT_2,
  SHAFT_3,
  SHAFT_4,
  TONFA_SHORT,
  TONFA_SHORT_MIRROR,
  TONFA_LONG,
  TONFA_LONG_MIRROR,
]);

// A board cell packs its material in the two low bits and its links to the
// neighbouring cells of the same piece in the next four bits.
export const CELL_SHAFT = 1;
export const CELL_GRIP = 2;
export const CELL_KIND = 3;
export const LINK_UP = 4;
export const LINK_RIGHT = 8;
export const LINK_DOWN = 16;
export const LINK_LEFT = 32;

const TURNS = 4;

export interface PieceCell {
  readonly dx: number;
  readonly dy: number;
  readonly value: number;
}

type ShapeCell = readonly [dx: number, dy: number, material: number];

interface Shape {
  readonly box: number;
  readonly cells: readonly ShapeCell[];
}

const S = CELL_SHAFT;
const G = CELL_GRIP;

// Rotation 0: the shaft lies flat, the grip of a tonfa points up.
const SHAPES: readonly Shape[] = [
  { box: 2, cells: [[0, 0, S], [1, 0, S]] },
  { box: 3, cells: [[0, 1, S], [1, 1, S], [2, 1, S]] },
  { box: 4, cells: [[0, 1, S], [1, 1, S], [2, 1, S], [3, 1, S]] },
  { box: 3, cells: [[0, 0, G], [0, 1, S], [1, 1, S], [2, 1, S]] },
  { box: 3, cells: [[2, 0, G], [0, 1, S], [1, 1, S], [2, 1, S]] },
  { box: 4, cells: [[1, 0, G], [0, 1, S], [1, 1, S], [2, 1, S], [3, 1, S]] },
  { box: 4, cells: [[2, 0, G], [0, 1, S], [1, 1, S], [2, 1, S], [3, 1, S]] },
];

const NEIGHBOURS: readonly (readonly [bit: number, dx: number, dy: number])[] = [
  [LINK_UP, 0, -1],
  [LINK_RIGHT, 1, 0],
  [LINK_DOWN, 0, 1],
  [LINK_LEFT, -1, 0],
];

// Quarter turn clockwise inside the box (screen y points down).
const turn = (box: number, [dx, dy, material]: ShapeCell): ShapeCell => [box - 1 - dy, dx, material];

function withLinks(cells: readonly ShapeCell[]): readonly PieceCell[] {
  const has = (x: number, y: number): boolean => cells.some(([dx, dy]) => dx === x && dy === y);
  return Object.freeze(
    cells.map(([dx, dy, material]) => {
      const links = NEIGHBOURS.reduce((acc, [bit, ox, oy]) => (has(dx + ox, dy + oy) ? acc | bit : acc), 0);
      return Object.freeze({ dx, dy, value: material | links });
    }),
  );
}

function rotations(shape: Shape): readonly (readonly PieceCell[])[] {
  const out: (readonly PieceCell[])[] = [];
  let cells = shape.cells;
  for (let r = 0; r < TURNS; r++) {
    out.push(withLinks(cells));
    cells = cells.map((c) => turn(shape.box, c));
  }
  return Object.freeze(out);
}

const TABLE: readonly (readonly (readonly PieceCell[])[])[] = Object.freeze(SHAPES.map(rotations));

const normalRot = (rot: number): number => ((rot % TURNS) + TURNS) % TURNS;

export function pieceCells(kind: number, rot: number): readonly PieceCell[] {
  return TABLE[kind]![normalRot(rot)]!;
}

export function pieceBox(kind: number): number {
  return SHAPES[kind]!.box;
}

export function pieceSize(kind: number): number {
  return SHAPES[kind]!.cells.length;
}

export function drawBag(rng: RngState): { readonly bag: readonly number[]; readonly rng: RngState } {
  const shuffled = shuffle(rng, BAG);
  return { bag: shuffled.items, rng: shuffled.state };
}
