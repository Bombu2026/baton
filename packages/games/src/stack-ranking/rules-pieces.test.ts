import { describe, expect, test } from "bun:test";
import { rngFromSeed, type RngState } from "@baton/engine";
import {
  BAG,
  CELL_GRIP,
  CELL_KIND,
  CELL_SHAFT,
  drawBag,
  LINK_DOWN,
  LINK_LEFT,
  LINK_RIGHT,
  LINK_UP,
  PIECE_KINDS,
  PIECE_NAMES,
  pieceBox,
  pieceCells,
  pieceSize,
  SHAFT_2,
  SHAFT_3,
  SHAFT_4,
  TONFA_LONG,
  TONFA_LONG_MIRROR,
  TONFA_SHORT,
  TONFA_SHORT_MIRROR,
  type PieceCell,
} from "./rules-pieces";
import { seedOf } from "./test-helpers";

const key = (cells: readonly PieceCell[]): string =>
  cells
    .map((c) => `${c.dx},${c.dy},${c.value & CELL_KIND}`)
    .sort()
    .join(" ");

// Translates cells so the bounding box starts at 0,0: compares shapes regardless of position.
function normalized(cells: readonly { dx: number; dy: number; value: number }[]): string {
  const minX = Math.min(...cells.map((c) => c.dx));
  const minY = Math.min(...cells.map((c) => c.dy));
  return key(cells.map((c) => ({ dx: c.dx - minX, dy: c.dy - minY, value: c.value })));
}

const shaftCells = (cells: readonly PieceCell[]) => cells.filter((c) => (c.value & CELL_KIND) === CELL_SHAFT);
const gripCells = (cells: readonly PieceCell[]) => cells.filter((c) => (c.value & CELL_KIND) === CELL_GRIP);

describe("piece set", () => {
  test("has seven kinds: three shafts, two tonfas and their mirrors", () => {
    expect(PIECE_KINDS).toBe(7);
    expect(PIECE_NAMES).toEqual([
      "shaft-2",
      "shaft-3",
      "shaft-4",
      "tonfa-short",
      "tonfa-short-mirror",
      "tonfa-long",
      "tonfa-long-mirror",
    ]);
    expect(BAG).toEqual([SHAFT_2, SHAFT_3, SHAFT_4, TONFA_SHORT, TONFA_SHORT_MIRROR, TONFA_LONG, TONFA_LONG_MIRROR]);
    expect(BAG.map(pieceSize)).toEqual([2, 3, 4, 4, 4, 5, 5]);
  });

  test("shafts are straight lines of 2, 3 and 4 cells with no grip", () => {
    for (const [kind, length] of [[SHAFT_2, 2], [SHAFT_3, 3], [SHAFT_4, 4]] as const) {
      const cells = pieceCells(kind, 0);
      expect(gripCells(cells)).toHaveLength(0);
      expect(new Set(cells.map((c) => c.dy)).size).toBe(1);
      expect(normalized(cells)).toBe(key(Array.from({ length }, (_, i) => ({ dx: i, dy: 0, value: CELL_SHAFT }))));
    }
  });

  test("the short tonfa has a 3-cell shaft and a side grip at one end", () => {
    for (const kind of [TONFA_SHORT, TONFA_SHORT_MIRROR]) {
      const cells = pieceCells(kind, 0);
      const shaft = shaftCells(cells);
      const grip = gripCells(cells);
      expect(shaft).toHaveLength(3);
      expect(grip).toHaveLength(1);
      const xs = shaft.map((c) => c.dx).sort((a, b) => a - b);
      expect(grip[0]!.dy).toBe(shaft[0]!.dy - 1);
      expect([xs[0], xs[2]]).toContain(grip[0]!.dx);
    }
  });

  test("the long tonfa has a 4-cell shaft and a side grip at the second cell", () => {
    for (const kind of [TONFA_LONG, TONFA_LONG_MIRROR]) {
      const cells = pieceCells(kind, 0);
      const shaft = shaftCells(cells);
      const grip = gripCells(cells);
      expect(shaft).toHaveLength(4);
      expect(grip).toHaveLength(1);
      const xs = shaft.map((c) => c.dx).sort((a, b) => a - b);
      expect(grip[0]!.dy).toBe(shaft[0]!.dy - 1);
      expect([xs[1], xs[2]]).toContain(grip[0]!.dx);
    }
  });

  test("each mirror is the reflection of its tonfa and not one of its rotations", () => {
    for (const [kind, mirror] of [[TONFA_SHORT, TONFA_SHORT_MIRROR], [TONFA_LONG, TONFA_LONG_MIRROR]] as const) {
      const reflected = pieceCells(kind, 0).map((c) => ({ dx: -c.dx, dy: c.dy, value: c.value }));
      expect(normalized(pieceCells(mirror, 0))).toBe(normalized(reflected));
      const rotations = [0, 1, 2, 3].map((r) => normalized(pieceCells(kind, r)));
      expect(rotations).not.toContain(normalized(pieceCells(mirror, 0)));
    }
  });

  test("four quarter turns come back to the start and every cell stays in the box", () => {
    for (const kind of BAG) {
      const box = pieceBox(kind);
      for (let rot = 0; rot < 4; rot++) {
        for (const c of pieceCells(kind, rot)) {
          expect(c.dx).toBeGreaterThanOrEqual(0);
          expect(c.dx).toBeLessThan(box);
          expect(c.dy).toBeGreaterThanOrEqual(0);
          expect(c.dy).toBeLessThan(box);
        }
      }
      expect(key(pieceCells(kind, 4))).toBe(key(pieceCells(kind, 0)));
      expect(key(pieceCells(kind, -1))).toBe(key(pieceCells(kind, 3)));
    }
  });

  test("a quarter turn is clockwise", () => {
    const flat = pieceCells(SHAFT_3, 0);
    const turned = pieceCells(SHAFT_3, 1);
    expect(new Set(flat.map((c) => c.dy)).size).toBe(1);
    expect(new Set(turned.map((c) => c.dx)).size).toBe(1);
    const grip = (rot: number) => gripCells(pieceCells(TONFA_SHORT, rot))[0]!;
    const shaftOf = (rot: number) => shaftCells(pieceCells(TONFA_SHORT, rot));
    expect(grip(0).dy).toBeLessThan(shaftOf(0)[0]!.dy);
    expect(grip(1).dx).toBeGreaterThan(shaftOf(1)[0]!.dx);
  });

  test("links join each cell to its neighbours in the same piece, both ways", () => {
    const dirs = [
      [LINK_UP, 0, -1, LINK_DOWN],
      [LINK_RIGHT, 1, 0, LINK_LEFT],
      [LINK_DOWN, 0, 1, LINK_UP],
      [LINK_LEFT, -1, 0, LINK_RIGHT],
    ] as const;
    for (const kind of BAG) {
      for (let rot = 0; rot < 4; rot++) {
        const cells = pieceCells(kind, rot);
        for (const c of cells) {
          for (const [bit, dx, dy, back] of dirs) {
            const n = cells.find((o) => o.dx === c.dx + dx && o.dy === c.dy + dy);
            expect((c.value & bit) !== 0).toBe(n !== undefined);
            if (n !== undefined) expect(n.value & back).toBe(back);
          }
        }
      }
    }
  });
});

describe("bags", () => {
  test("every bag holds the same pieces in a seed-dependent order", () => {
    let rng: RngState = rngFromSeed(seedOf("bags"));
    const orders = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const draw = drawBag(rng);
      rng = draw.rng;
      expect([...draw.bag].sort((a, b) => a - b)).toEqual([...BAG]);
      orders.add(draw.bag.join(""));
    }
    expect(orders.size).toBeGreaterThan(10);
  });

  test("two seeds give different first bags and one seed gives the same bag twice", () => {
    const firsts = new Set<string>();
    for (let i = 0; i < 30; i++) firsts.add(drawBag(rngFromSeed(seedOf(`bag/${i}`))).bag.join(""));
    expect(firsts.size).toBeGreaterThan(20);
    const a = drawBag(rngFromSeed(seedOf("same")));
    expect(drawBag(rngFromSeed(seedOf("same")))).toEqual(a);
  });
});
