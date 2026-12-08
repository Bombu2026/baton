import { describe, expect, test } from "bun:test";
import {
  cellAt,
  clearRows,
  collides,
  COLS,
  dropDistance,
  EMPTY_BOARD,
  lockPiece,
  rotated,
  ROWS,
  shifted,
  spawnPiece,
  type ActivePiece,
} from "./rules-board";
import {
  BAG,
  CELL_GRIP,
  CELL_KIND,
  CELL_SHAFT,
  LINK_DOWN,
  LINK_LEFT,
  LINK_RIGHT,
  LINK_UP,
  pieceCells,
  SHAFT_2,
  SHAFT_3,
  SHAFT_4,
  TONFA_LONG,
  TONFA_SHORT,
} from "./rules-pieces";
import { boardFrom, deepFreeze } from "./test-helpers";

const cellsOf = (p: ActivePiece) => pieceCells(p.kind, p.rot).map((c) => ({ x: p.x + c.dx, y: p.y + c.dy }));

describe("grid and spawn", () => {
  test("the cabinet is 8 columns by 14 rows", () => {
    expect(COLS).toBe(8);
    expect(ROWS).toBe(14);
    expect(EMPTY_BOARD).toHaveLength(112);
    expect(EMPTY_BOARD.every((v) => v === 0)).toBe(true);
    expect(Object.isFrozen(EMPTY_BOARD)).toBe(true);
  });

  test("each piece spawns flat, centred, with its top cell on row 0", () => {
    for (const kind of BAG) {
      const cells = cellsOf(spawnPiece(kind));
      expect(Math.min(...cells.map((c) => c.y))).toBe(0);
      const left = Math.min(...cells.map((c) => c.x));
      const right = COLS - 1 - Math.max(...cells.map((c) => c.x));
      expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
      expect(collides(EMPTY_BOARD, spawnPiece(kind))).toBe(false);
    }
    expect(cellsOf(spawnPiece(SHAFT_4)).map((c) => c.x)).toEqual([2, 3, 4, 5]);
  });
});

describe("collision", () => {
  const board = deepFreeze(boardFrom(["...#...."]));

  test("walls and floor collide, open space does not", () => {
    const flat = spawnPiece(SHAFT_2);
    expect(collides(board, flat)).toBe(false);
    expect(collides(board, { ...flat, x: -1 })).toBe(true);
    expect(collides(board, { ...flat, x: COLS - 1 })).toBe(true);
    expect(collides(board, { ...flat, y: ROWS })).toBe(true);
    expect(collides(board, { ...flat, y: ROWS - 1 })).toBe(true);
  });

  test("a filled cell collides", () => {
    expect(collides(board, { ...spawnPiece(SHAFT_2), x: 3, y: ROWS - 1 })).toBe(true);
    expect(collides(board, { ...spawnPiece(SHAFT_2), x: 4, y: ROWS - 1 })).toBe(false);
  });

  test("cells above the top row are free while inside the walls", () => {
    expect(collides(EMPTY_BOARD, { kind: SHAFT_4, rot: 1, x: 0, y: -3 })).toBe(false);
    expect(collides(EMPTY_BOARD, { kind: SHAFT_4, rot: 1, x: -3, y: -3 })).toBe(true);
  });
});

describe("moves and rotation", () => {
  test("a piece shifts one column and stops at the wall", () => {
    const start = spawnPiece(SHAFT_4);
    expect(shifted(EMPTY_BOARD, start, -1, 0)).toEqual({ ...start, x: start.x - 1 });
    expect(shifted(EMPTY_BOARD, start, 1, 0)).toEqual({ ...start, x: start.x + 1 });
    expect(shifted(EMPTY_BOARD, { ...start, x: -1 }, -1, 0)).toBeNull();
    expect(shifted(EMPTY_BOARD, { ...start, x: COLS - 4 }, 1, 0)).toBeNull();
  });

  test("a piece stops against another piece", () => {
    const board = boardFrom(["#.......", "#......."]);
    const piece: ActivePiece = { kind: SHAFT_2, rot: 1, x: 0, y: ROWS - 2 };
    expect(cellsOf(piece).map((c) => c.x)).toEqual([1, 1]);
    expect(shifted(board, piece, -1, 0)).toBeNull();
    expect(shifted(board, piece, 1, 0)).toEqual({ ...piece, x: 1 });
  });

  test("a quarter turn succeeds in open space", () => {
    const start = spawnPiece(TONFA_LONG);
    expect(rotated(EMPTY_BOARD, { ...start, y: 4 })).toEqual({ ...start, y: 4, rot: 1 });
    expect(rotated(EMPTY_BOARD, { ...start, y: 4, rot: 3 })).toEqual({ ...start, y: 4, rot: 0 });
  });

  test("a quarter turn is refused against a wall", () => {
    const upright: ActivePiece = { kind: SHAFT_4, rot: 1, x: -2, y: 5 };
    expect(cellsOf(upright).every((c) => c.x === 0)).toBe(true);
    expect(collides(EMPTY_BOARD, upright)).toBe(false);
    expect(rotated(EMPTY_BOARD, upright)).toBeNull();
  });

  test("a quarter turn is refused against a piece", () => {
    const upright: ActivePiece = { kind: SHAFT_4, rot: 1, x: 1, y: 5 };
    expect(cellsOf(upright).every((c) => c.x === 3)).toBe(true);
    const blocked = boardFrom([".#......", "........", "........", "........", "........", "........", "........"]);
    expect(cellAt(blocked, 1, 7)).toBe(CELL_SHAFT);
    expect(collides(blocked, upright)).toBe(false);
    expect(rotated(blocked, upright)).toBeNull();
    expect(rotated(EMPTY_BOARD, upright)).toEqual({ ...upright, rot: 2 });
  });
});

describe("drop and lock", () => {
  test("the drop distance reaches the floor or the stack", () => {
    const flat = spawnPiece(SHAFT_4);
    expect(dropDistance(EMPTY_BOARD, flat)).toBe(ROWS - 1);
    const board = boardFrom(["....#...", "....#..."]);
    expect(dropDistance(board, flat)).toBe(ROWS - 3);
    expect(dropDistance(board, { ...flat, y: flat.y + ROWS - 3 })).toBe(0);
  });

  test("locking writes shaft and grip cells with their links", () => {
    const piece: ActivePiece = { ...spawnPiece(TONFA_SHORT), y: ROWS - 2 };
    const locked = lockPiece(deepFreeze([...EMPTY_BOARD]), piece);
    expect(locked.overflow).toBe(false);
    const filled = locked.board.flatMap((v, i) => (v === 0 ? [] : [i]));
    expect(filled).toHaveLength(4);
    const grip = locked.board.find((v) => (v & CELL_KIND) === CELL_GRIP);
    expect(grip).toBe(CELL_GRIP | LINK_DOWN);
    expect(cellAt(locked.board, 3, ROWS - 1)).toBe(CELL_SHAFT | LINK_LEFT | LINK_RIGHT);
    expect(cellAt(locked.board, -1, 0)).toBe(0);
    expect(cellAt(locked.board, 0, ROWS)).toBe(0);
  });

  test("locking a cell above the top row overflows", () => {
    const tall: ActivePiece = { kind: SHAFT_4, rot: 1, x: 0, y: -1 };
    const locked = lockPiece(EMPTY_BOARD, tall);
    expect(locked.overflow).toBe(true);
    expect([0, 1, 2].map((y) => cellAt(locked.board, 2, y) & CELL_KIND)).toEqual([CELL_SHAFT, CELL_SHAFT, CELL_SHAFT]);
  });
});

describe("filing rows", () => {
  test("a full row is filed and the stack above drops one row", () => {
    const board = deepFreeze(boardFrom(["..#.....", "########"]));
    const result = clearRows(board);
    expect(result.count).toBe(1);
    expect(result.mask).toBe(1 << (ROWS - 1));
    expect(result.board).toEqual(boardFrom(["..#....."]));
  });

  test("two separate full rows are filed together", () => {
    const result = clearRows(boardFrom(["########", "#.......", "########"]));
    expect(result.count).toBe(2);
    expect(result.mask).toBe((1 << (ROWS - 1)) | (1 << (ROWS - 3)));
    expect(result.board).toEqual(boardFrom(["#......."]));
  });

  test("a board without a full row comes back unchanged", () => {
    const board = boardFrom(["#######."]);
    const result = clearRows(board);
    expect(result).toEqual({ board, count: 0, mask: 0 });
  });

  test("links that crossed a filed row are cut", () => {
    const upright: ActivePiece = { kind: SHAFT_3, rot: 1, x: -1, y: ROWS - 3 };
    const stacked = lockPiece(boardFrom(["........", ".#######", "........"]), upright).board;
    expect(cellAt(stacked, 0, ROWS - 3)).toBe(CELL_SHAFT | LINK_DOWN);
    const result = clearRows(stacked);
    expect(result.count).toBe(1);
    expect(cellAt(result.board, 0, ROWS - 2)).toBe(CELL_SHAFT);
    expect(cellAt(result.board, 0, ROWS - 1)).toBe(CELL_SHAFT);
  });

  test("links inside the remaining stack are kept", () => {
    const flat: ActivePiece = { kind: SHAFT_2, rot: 0, x: 0, y: ROWS - 2 };
    const stacked = lockPiece(boardFrom(["........", "..######"]), flat).board;
    const result = clearRows(stacked);
    expect(result.count).toBe(0);
    expect(cellAt(result.board, 0, ROWS - 2)).toBe(CELL_SHAFT | LINK_RIGHT);
    expect(cellAt(result.board, 1, ROWS - 2)).toBe(CELL_SHAFT | LINK_LEFT);
    expect(LINK_UP).toBeGreaterThan(CELL_KIND);
  });
});
