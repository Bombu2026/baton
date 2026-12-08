import { LINK_DOWN, LINK_UP, pieceBox, pieceCells } from "./rules-pieces";

export const COLS = 8;
export const ROWS = 14;
const CELLS = COLS * ROWS;

// Row-major, row 0 at the top. 0 is empty, otherwise a packed cell from rules-pieces.
export type Board = readonly number[];

export const EMPTY_BOARD: Board = Object.freeze(Array.from({ length: CELLS }, () => 0));

export interface ActivePiece {
  readonly kind: number;
  readonly rot: number;
  readonly x: number;
  readonly y: number;
}

export interface Lock {
  readonly board: Board;
  readonly overflow: boolean;
}

export interface Clear {
  readonly board: Board;
  readonly count: number;
  readonly mask: number;
}

export function cellAt(board: Board, x: number, y: number): number {
  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return 0;
  return board[y * COLS + x]!;
}

export function spawnPiece(kind: number): ActivePiece {
  const top = pieceCells(kind, 0).reduce((min, c) => (c.dy < min ? c.dy : min), pieceBox(kind));
  return { kind, rot: 0, x: (COLS - pieceBox(kind)) >> 1, y: -top };
}

// Cells above row 0 are free while they stay between the walls.
export function collides(board: Board, piece: ActivePiece): boolean {
  return pieceCells(piece.kind, piece.rot).some((c) => {
    const x = piece.x + c.dx;
    const y = piece.y + c.dy;
    if (x < 0 || x >= COLS || y >= ROWS) return true;
    return y >= 0 && board[y * COLS + x]! !== 0;
  });
}

export function shifted(board: Board, piece: ActivePiece, dx: number, dy: number): ActivePiece | null {
  const moved = { ...piece, x: piece.x + dx, y: piece.y + dy };
  return collides(board, moved) ? null : moved;
}

// A quarter turn clockwise in place. A blocked turn is refused: no kick.
export function rotated(board: Board, piece: ActivePiece): ActivePiece | null {
  const turned = { ...piece, rot: (piece.rot + 1) & 3 };
  return collides(board, turned) ? null : turned;
}

export function dropDistance(board: Board, piece: ActivePiece): number {
  let distance = 0;
  while (!collides(board, { ...piece, y: piece.y + distance + 1 })) distance++;
  return distance;
}

export function lockPiece(board: Board, piece: ActivePiece): Lock {
  const next = [...board];
  let overflow = false;
  for (const c of pieceCells(piece.kind, piece.rot)) {
    const y = piece.y + c.dy;
    if (y < 0) overflow = true;
    else next[y * COLS + piece.x + c.dx] = c.value;
  }
  return { board: next, overflow };
}

const rowAt = (board: Board, y: number): readonly number[] => board.slice(y * COLS, (y + 1) * COLS);
const isFull = (row: readonly number[]): boolean => row.every((v) => v !== 0);

// Links that crossed a filed row point at a cell that is gone, so they are cut.
function keptRow(board: Board, y: number, fullMask: number): readonly number[] {
  const cut = (fullMask >> (y + 1)) & 1 ? LINK_DOWN : 0;
  const cutUp = y > 0 && (fullMask >> (y - 1)) & 1 ? LINK_UP : 0;
  const strip = cut | cutUp;
  return rowAt(board, y).map((v) => v & ~strip);
}

export function clearRows(board: Board): Clear {
  let mask = 0;
  let count = 0;
  for (let y = 0; y < ROWS; y++) {
    if (isFull(rowAt(board, y))) {
      mask |= 1 << y;
      count++;
    }
  }
  if (count === 0) return { board, count, mask };
  const kept: number[] = [];
  for (let y = 0; y < ROWS; y++) {
    if (((mask >> y) & 1) === 0) kept.push(...keptRow(board, y, mask));
  }
  return { board: [...Array.from({ length: count * COLS }, () => 0), ...kept], count, mask };
}
