import { describe, expect, test } from "bun:test";
import { simulate, stateHash, type InputEvent } from "@baton/engine";
import { COLS, dropDistance, EMPTY_BOARD, ROWS, spawnPiece, type ActivePiece, type Board } from "./rules-board";
import { pieceCells, SHAFT_2, SHAFT_3, SHAFT_4, TONFA_LONG } from "./rules-pieces";
import {
  CODE_DROP,
  CODE_LEFT,
  CODE_RIGHT,
  CODE_ROTATE,
  DURATION_TICKS,
  gravityInterval,
  LINE_SCORES,
  quarterOf,
  stackRankingGame as game,
  takeNext,
  type StackState,
} from "./rules";
import { boardFrom, deepFreeze, seedOf, unwrap } from "./test-helpers";

const seed = seedOf("rules");
const press = (code: number, tick = 0): InputEvent => ({ tick, code, x: 0, y: 0 });
const stepCode = (s: StackState, code: number): StackState => game.step(deepFreeze(s), [press(code, s.tick)]);
const idle = (s: StackState, ticks: number): StackState => {
  let state = s;
  for (let i = 0; i < ticks; i++) state = game.step(state, []);
  return state;
};
const withSetup = (board: Board, piece: ActivePiece, extra: Partial<StackState> = {}): StackState =>
  deepFreeze({ ...game.init(seed), board, piece, ...extra });

describe("start", () => {
  test("opens on an empty cabinet with a piece at the top and a next piece", () => {
    const s = game.init(seed);
    expect(s.tick).toBe(0);
    expect(s.score).toBe(0);
    expect(s.over).toBe(false);
    expect(s.board).toEqual(EMPTY_BOARD);
    expect(s.piece).toEqual(spawnPiece(s.piece!.kind));
    expect(s.queue.length).toBeGreaterThanOrEqual(1);
    expect(game.init(seed)).toEqual(s);
    expect(game.isOver(s)).toBe(false);
  });
});

describe("one action per input", () => {
  test("left and right shift the piece one column", () => {
    const s = game.init(seed);
    expect(stepCode(s, CODE_LEFT).piece!.x).toBe(s.piece!.x - 1);
    expect(stepCode(s, CODE_RIGHT).piece!.x).toBe(s.piece!.x + 1);
  });

  test("a shift into the wall is ignored", () => {
    const s = withSetup(EMPTY_BOARD, { kind: SHAFT_2, rot: 0, x: 0, y: 3 });
    expect(stepCode(s, CODE_LEFT).piece).toEqual(s.piece);
  });

  test("rotate turns the piece a quarter and a blocked turn is ignored", () => {
    const open = withSetup(EMPTY_BOARD, { kind: TONFA_LONG, rot: 0, x: 2, y: 4 });
    expect(stepCode(open, CODE_ROTATE).piece!.rot).toBe(1);
    const walled = withSetup(EMPTY_BOARD, { kind: SHAFT_4, rot: 1, x: -2, y: 4 });
    expect(stepCode(walled, CODE_ROTATE).piece).toEqual(walled.piece);
  });

  test("drop locks the piece at the bottom and brings the next piece", () => {
    const s = game.init(seed);
    const next = stepCode(s, CODE_DROP);
    expect(next.pieces).toBe(1);
    expect(next.board.slice((ROWS - 1) * COLS).some((v) => v !== 0)).toBe(true);
    expect(next.piece!.kind).toBe(s.queue[0]!);
    expect(next.score).toBe(0);
  });

  test("unknown codes change nothing but the clock", () => {
    const s = game.init(seed);
    for (const code of [0, 5, 9, 255]) {
      const next = stepCode(s, code);
      expect({ ...next, tick: 0, fallTimer: 0 }).toEqual({ ...s, fallTimer: 0 });
    }
  });
});

describe("gravity", () => {
  test("the piece falls one row per interval", () => {
    const s = game.init(seed);
    expect(idle(s, 39).piece!.y).toBe(s.piece!.y);
    expect(idle(s, 40).piece!.y).toBe(s.piece!.y + 1);
    expect(idle(s, 80).piece!.y).toBe(s.piece!.y + 2);
  });

  test("the interval tightens by steps with elapsed time", () => {
    expect([0, 1349, 1350, 2699, 2700, 4049, 4050, 5399].map(gravityInterval)).toEqual([
      40, 40, 30, 30, 22, 22, 15, 15,
    ]);
    expect([0, 1350, 2700, 4050, 5399].map(quarterOf)).toEqual([1, 2, 3, 4, 4]);
    const late = withSetup(EMPTY_BOARD, spawnPiece(SHAFT_3), { tick: 4050, fallTimer: 0 });
    expect(idle(late, 14).piece!.y).toBe(late.piece!.y);
    expect(idle(late, 15).piece!.y).toBe(late.piece!.y + 1);
  });

  test("the interval ignores the score", () => {
    const poor = withSetup(EMPTY_BOARD, spawnPiece(SHAFT_3), { tick: 1350, score: 0 });
    const rich = withSetup(EMPTY_BOARD, spawnPiece(SHAFT_3), { tick: 1350, score: 90_000 });
    expect(idle(rich, 30).piece).toEqual(idle(poor, 30).piece);
    expect(idle(poor, 30).piece!.y).toBe(poor.piece!.y + 1);
  });

  test("a resting piece locks on the next gravity tick", () => {
    const resting: ActivePiece = { ...spawnPiece(SHAFT_2), y: ROWS - 1 };
    const s = withSetup(EMPTY_BOARD, resting, { fallTimer: 38 });
    expect(idle(s, 1).pieces).toBe(0);
    const locked = idle(s, 2);
    expect(locked.pieces).toBe(1);
    expect(locked.board.slice((ROWS - 1) * COLS).filter((v) => v !== 0)).toHaveLength(2);
    expect(locked.piece!.y).toBe(spawnPiece(locked.piece!.kind).y);
  });
});

describe("filing rows and score", () => {
  const cases = [
    { rows: 1, kind: SHAFT_2, rot: 0, x: 6, filler: "######.." },
    { rows: 2, kind: SHAFT_2, rot: 1, x: 6, filler: "#######." },
    { rows: 3, kind: SHAFT_3, rot: 1, x: 6, filler: "#######." },
    { rows: 4, kind: SHAFT_4, rot: 1, x: 5, filler: "#######." },
  ] as const;

  for (const c of cases) {
    test(`${c.rows} row(s) filed at once score ${LINE_SCORES[c.rows]}`, () => {
      const board = boardFrom(Array.from({ length: c.rows }, () => c.filler));
      const s = withSetup(board, { kind: c.kind, rot: c.rot, x: c.x, y: 0 }, { tick: 77 });
      const next = stepCode(s, CODE_DROP);
      expect(next.score).toBe(LINE_SCORES[c.rows]!);
      expect(next.rows).toBe(c.rows);
      expect(next.lastClearCount).toBe(c.rows);
      expect(next.lastClearTick).toBe(77);
      expect(next.board).toEqual(EMPTY_BOARD);
      expect(game.score(next)).toBe(next.score);
    });
  }

  test("the score table is 100, 300, 600 and 1000", () => {
    expect(LINE_SCORES).toEqual([0, 100, 300, 600, 1000]);
  });

  test("a drop without a full row scores nothing", () => {
    const s = withSetup(boardFrom(["##......"]), spawnPiece(SHAFT_3));
    const next = stepCode(s, CODE_DROP);
    expect(next.score).toBe(0);
    expect(next.lastClearCount).toBe(0);
  });
});

describe("end of game", () => {
  test("dropping in the centre overflows the cabinet before the clock", () => {
    let s = game.init(seed);
    while (!game.isOver(s)) s = game.step(s, s.tick % 3 === 0 ? [press(CODE_DROP, s.tick)] : []);
    expect(s.over).toBe(true);
    expect(s.piece).toBeNull();
    expect(s.tick).toBeLessThan(600);
  });

  test("a piece locked above the top row overflows", () => {
    const column = boardFrom(Array.from({ length: ROWS - 3 }, () => "....#..."));
    const s = withSetup(column, { kind: SHAFT_4, rot: 1, x: 2, y: -1 });
    expect(dropDistance(s.board, s.piece!)).toBe(0);
    const next = stepCode(s, CODE_DROP);
    expect(next.over).toBe(true);
    expect(game.isOver(next)).toBe(true);
  });

  test("no input at all ends by overflow", () => {
    const run = unwrap(simulate(game, seed, [], DURATION_TICKS));
    expect(run.state.over).toBe(true);
    expect(run.ticksRun).toBeLessThan(DURATION_TICKS);
  });

  test("the clock ends the game at 90 seconds", () => {
    const s = withSetup(EMPTY_BOARD, spawnPiece(SHAFT_2), { tick: DURATION_TICKS - 1 });
    expect(game.isOver(s)).toBe(false);
    const last = game.step(s, []);
    expect(last.tick).toBe(DURATION_TICKS);
    expect(last.over).toBe(false);
    expect(game.isOver(last)).toBe(true);
  });

  test("a finished game no longer moves", () => {
    const over = deepFreeze({ ...game.init(seed), over: true, piece: null });
    expect(game.step(over, [press(CODE_DROP)])).toBe(over);
  });
});

describe("purity", () => {
  test("step never mutates the state it receives", () => {
    let s = deepFreeze(game.init(seed));
    for (let t = 0; t < 400; t++) {
      const code = [CODE_LEFT, CODE_ROTATE, CODE_RIGHT, CODE_DROP][t % 4]!;
      s = deepFreeze(game.step(s, t % 5 === 0 ? [press(code, t)] : []));
    }
    expect(s.tick).toBeGreaterThan(0);
  });

  test("serialize covers the whole state", () => {
    const s = game.init(seed);
    const words = game.serialize(s);
    expect(words).toBeInstanceOf(Int32Array);
    expect(stateHash(game, s)).toBe(stateHash(game, game.init(seed)));
    const variants: StackState[] = [
      { ...s, tick: 1 },
      { ...s, score: 100 },
      { ...s, rows: 1 },
      { ...s, pieces: 1 },
      { ...s, fallTimer: 1 },
      { ...s, over: true },
      { ...s, piece: null },
      { ...s, piece: { ...s.piece!, rot: 1 } },
      { ...s, queue: [...s.queue, 0] },
      { ...s, board: boardFrom(["#......."]) },
      { ...s, lastClearCount: 1, lastClearTick: 0, lastClearMask: 1 },
      { ...s, rng: [s.rng[0] + 1, s.rng[1], s.rng[2], s.rng[3]] },
    ];
    const hashes = new Set(variants.map((v) => stateHash(game, v)));
    expect(hashes.size).toBe(variants.length);
    expect(hashes.has(stateHash(game, s))).toBe(false);
  });

  test("the queue always shows a next piece and follows the bags", () => {
    let draw = { kind: game.init(seed).piece!.kind, queue: game.init(seed).queue, rng: game.init(seed).rng };
    const sequence = [draw.kind];
    for (let i = 0; i < 69; i++) {
      draw = takeNext(draw.queue, draw.rng);
      expect(draw.queue.length).toBeGreaterThanOrEqual(1);
      sequence.push(draw.kind);
    }
    for (let bag = 0; bag < 10; bag++) {
      expect(sequence.slice(bag * 7, bag * 7 + 7).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    }
    expect(pieceCells(sequence[0]!, 0).length).toBeGreaterThan(0);
  });
});
