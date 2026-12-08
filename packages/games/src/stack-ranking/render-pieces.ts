import { shaftMaterials } from "@baton/art";
import { DOWN, LEFT, RIGHT, ROD_GRIP, ROD_SLEEVE, ROD_WHITE, UP, type Rod } from "./render-baton";
import { clearRows, collides, COLS, lockPiece, ROWS, type ActivePiece, type Board } from "./rules-board";
import { CELL_GRIP, CELL_KIND, CELL_SHAFT, PIECE_KINDS, pieceCells } from "./rules-pieces";
import type { StackState } from "./rules";

// The board only knows shaft, grip and links. The renderer remembers, per cell, whether a
// shaft cell is white or mint, which way its baton ran and how it was joined when it was
// filed, so a baton keeps its colours and its direction after a filed row cuts it.
// One byte per cell: material (bits 0-1), links at lock time (bits 2-5), vertical (bit 6).
export type Materials = Uint8Array;

const MAT_MASK = 3;
const ORIG_SHIFT = 2;
const VERTICAL = 64;

const isGrip = (value: number): boolean => (value & CELL_KIND) === CELL_GRIP;
/** Rule links (bits 2..5) as rod links (bits 0..3), same order: up, right, down, left. */
export const rodLinks = (value: number): number => (value >> 2) & 15;

interface Indexed {
  readonly dx: number;
  readonly dy: number;
  readonly i: number;
}

// Sleeve on the handle cell and the shorter side, white on the longer side, as on the reference.
function runMaterials(shaft: readonly Indexed[], grip: { dx: number; dy: number } | undefined, out: number[]): void {
  const sorted = [...shaft].sort((a, b) => a.dx - b.dx || a.dy - b.dy);
  const gripIndex = grip === undefined ? -1 : sorted.findIndex((c) => Math.abs(c.dx - grip.dx) + Math.abs(c.dy - grip.dy) === 1);
  const colours = shaftMaterials(sorted.length, gripIndex >= 0 ? gripIndex : null);
  sorted.forEach((c, k) => {
    out[c.i] = colours[k] === "sleeve" ? ROD_SLEEVE : ROD_WHITE;
  });
}

// Computed on the unrotated shape, so a turn carries the white end round with it.
const KIND_MATERIALS: readonly (readonly number[])[] = Array.from({ length: PIECE_KINDS }, (_, kind) => {
  const cells = pieceCells(kind, 0);
  const out = cells.map(() => ROD_GRIP);
  const shaft = cells.flatMap((c, i) => ((c.value & CELL_KIND) === CELL_SHAFT ? [{ dx: c.dx, dy: c.dy, i }] : []));
  runMaterials(shaft, cells.find((c) => isGrip(c.value)), out);
  return Object.freeze(out);
});

/** Every piece lies flat at rotation 0, so odd rotations stand its shaft up. */
const standsUp = (rot: number): boolean => (rot & 1) === 1;

/** Cells of a piece at its grid position, coloured, with their links. */
export function pieceRods(piece: ActivePiece): Rod[] {
  const materials = KIND_MATERIALS[piece.kind] ?? [];
  return pieceCells(piece.kind, piece.rot).map((c, i) => ({
    col: piece.x + c.dx,
    row: piece.y + c.dy,
    mat: materials[i] ?? ROD_WHITE,
    links: rodLinks(c.value),
    cut: 0,
    vertical: standsUp(piece.rot),
  }));
}

/** Same cells relative to the piece's box, for the in-tray. */
export function shapeRods(kind: number, rot: number): Rod[] {
  return pieceRods({ kind, rot, x: 0, y: 0 });
}

const NEIGHBOURS: readonly (readonly [rod: number, dx: number, dy: number])[] = [
  [UP, 0, -1],
  [RIGHT, 1, 0],
  [DOWN, 0, 1],
  [LEFT, -1, 0],
];

function component(board: Board, start: number, seen: Uint8Array): number[] {
  const out: number[] = [];
  const stack = [start];
  seen[start] = 1;
  while (stack.length > 0) {
    const i = stack.pop()!;
    out.push(i);
    const x = i % COLS;
    const y = (i - x) / COLS;
    for (const [bit, dx, dy] of NEIGHBOURS) {
      const nx = x + dx;
      const ny = y + dy;
      if ((rodLinks(board[i]!) & bit) === 0 || nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
      const j = ny * COLS + nx;
      if (board[j] !== 0 && seen[j] === 0) {
        seen[j] = 1;
        stack.push(j);
      }
    }
  }
  return out;
}

/** Best guess when no history is known: each linked group is coloured as a fresh baton. */
export function inferMaterials(board: Board): Materials {
  const mats = new Uint8Array(COLS * ROWS);
  const seen = new Uint8Array(COLS * ROWS);
  for (let i = 0; i < board.length; i++) {
    if (board[i] === 0 || seen[i] === 1) continue;
    const group = component(board, i, seen);
    const out: number[] = group.map(() => ROD_GRIP);
    const shaft: Indexed[] = [];
    let grip: { dx: number; dy: number } | undefined;
    group.forEach((cell, k) => {
      const dx = cell % COLS;
      const dy = (cell - dx) / COLS;
      if (isGrip(board[cell]!)) grip = { dx, dy };
      else shaft.push({ dx, dy, i: k });
    });
    runMaterials(shaft, grip, out);
    const upright = shaft.length > 1 && shaft.every((c) => c.dx === shaft[0]!.dx);
    group.forEach((cell, k) => {
      mats[cell] = out[k]! | (rodLinks(board[cell]!) << ORIG_SHIFT) | (upright ? VERTICAL : 0);
    });
  }
  return mats;
}

/** True when every occupied cell of the board has a material and nothing else does. */
export function matchesBoard(board: Board, mats: Materials): boolean {
  for (let i = 0; i < board.length; i++) if ((board[i] !== 0) !== (mats[i] !== 0)) return false;
  return true;
}

/** Writes a locked piece into a copy of the materials, then removes the filed rows. */
export function lockMaterials(mats: Materials, piece: ActivePiece, clearMask: number): Materials {
  const next = new Uint8Array(mats);
  const materials = KIND_MATERIALS[piece.kind] ?? [];
  const upright = standsUp(piece.rot) ? VERTICAL : 0;
  pieceCells(piece.kind, piece.rot).forEach((c, i) => {
    const y = piece.y + c.dy;
    if (y >= 0) next[y * COLS + piece.x + c.dx] = (materials[i] ?? ROD_WHITE) | (rodLinks(c.value) << ORIG_SHIFT) | upright;
  });
  if (clearMask === 0) return next;
  const kept: number[] = [];
  for (let y = 0; y < ROWS; y++) {
    if (((clearMask >> y) & 1) === 0) for (let x = 0; x < COLS; x++) kept.push(next[y * COLS + x]!);
  }
  const out = new Uint8Array(COLS * ROWS);
  out.set(kept, COLS * ROWS - kept.length);
  return out;
}

const sameBoard = (a: Board, b: Board): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * The piece that locked between two successive states: the active piece after at most one
 * move or turn, resting where it settled. Null when the transition was not a lock.
 */
export function findLocked(prev: StackState, next: StackState): ActivePiece | null {
  const p = prev.piece;
  if (p === null || next.pieces !== prev.pieces + 1) return null;
  for (const rot of [p.rot, (p.rot + 1) & 3]) {
    for (const x of [p.x, p.x - 1, p.x + 1]) {
      for (let y = p.y; y <= ROWS; y++) {
        const piece = { kind: p.kind, rot, x, y };
        if (collides(prev.board, piece)) break;
        if (!collides(prev.board, { ...piece, y: y + 1 })) continue;
        if (sameBoard(clearRows(lockPiece(prev.board, piece).board).board, next.board)) return piece;
        break;
      }
    }
  }
  return null;
}

/** Board cells with their remembered materials, as rods. */
export function boardRods(board: Board, mats: Materials, rowFrom = 0, rowTo = ROWS): Rod[] {
  const out: Rod[] = [];
  for (let y = rowFrom; y < rowTo; y++) {
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x;
      const v = board[i]!;
      if (v === 0) continue;
      const m = mats[i]!;
      const links = rodLinks(v);
      const mat = isGrip(v) ? ROD_GRIP : (m & MAT_MASK) === ROD_SLEEVE ? ROD_SLEEVE : ROD_WHITE;
      out.push({ col: x, row: y, mat, links, cut: ((m >> ORIG_SHIFT) & 15) & ~links, vertical: (m & VERTICAL) !== 0 });
    }
  }
  return out;
}

/** Tallest occupied row counted from the floor: 0 for an empty cabinet, 14 when full. */
export function stackHeight(board: Board): number {
  const first = board.findIndex((v) => v !== 0);
  return first < 0 ? 0 : ROWS - Math.floor(first / COLS);
}

export interface Group {
  readonly cells: readonly Rod[];
  /** Grid position of the group's top-left cell. */
  readonly col: number;
  readonly row: number;
}

/** Linked groups of the board (one per baton or baton stub), cells relative to the group. */
export function boardGroups(board: Board, mats: Materials): Group[] {
  const seen = new Uint8Array(COLS * ROWS);
  const all = boardRods(board, mats);
  const at = new Map(all.map((c) => [c.row * COLS + c.col, c] as const));
  const out: Group[] = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] === 0 || seen[i] === 1) continue;
    const cells = component(board, i, seen).flatMap((j) => at.get(j) ?? []);
    const col = Math.min(...cells.map((c) => c.col));
    const row = Math.min(...cells.map((c) => c.row));
    out.push({ col, row, cells: cells.map((c) => ({ ...c, col: c.col - col, row: c.row - row })) });
  }
  return out;
}
