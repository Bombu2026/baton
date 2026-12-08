import { sha256, utf8, type InputEvent, type Result } from "@baton/engine";
import {
  DURATION_TICKS,
  LINE_SCORES,
  MAX_EVENTS,
  MIN_GRAVITY_INTERVAL,
  stackRankingGame,
  type StackState,
} from "./rules";
import { COLS, ROWS, type Board } from "./rules-board";
import { BAG, CELL_GRIP, CELL_SHAFT, pieceSize } from "./rules-pieces";

export interface ScoreBound {
  readonly pieces: number;
  readonly cells: number;
  readonly rows: number;
  readonly score: number;
}

// Proof of the score bound, link by link:
// 1. Only a drop input or a gravity tick locks a piece. Drops are bounded by maxEvents.
// 2. A gravity lock needs a full interval since the spawn or the previous gravity lock,
//    so gravity locks are bounded by maxTicks / MIN_GRAVITY_INTERVAL.
// 3. Pieces come in bags of 7, so N pieces hold at most floor(N/7) full bags of cells
//    plus the largest (N mod 7) pieces.
// 4. A filed row consumes 8 cells and is worth at most 250 points.
export function scoreBound(): ScoreBound {
  const pieces = MAX_EVENTS + Math.floor(DURATION_TICKS / MIN_GRAVITY_INTERVAL);
  return { pieces, ...cellBound(pieces) };
}

export function cellBound(pieces: number): Omit<ScoreBound, "pieces"> {
  const bagCells = BAG.reduce((sum, kind) => sum + pieceSize(kind), 0);
  const largest = BAG.map(pieceSize).sort((a, b) => b - a);
  const partial = largest.slice(0, pieces % BAG.length).reduce((a, b) => a + b, 0);
  const cells = Math.floor(pieces / BAG.length) * bagCells + partial;
  const rows = Math.floor(cells / COLS);
  const perRow = Math.max(...LINE_SCORES.map((s, k) => (k === 0 ? 0 : Math.ceil(s / k))));
  return { cells, rows, score: rows * perRow };
}

export const seedOf = (label: string): Uint8Array => sha256(utf8(`stack-ranking/test/${label}`));

export interface Played {
  readonly state: StackState;
  readonly used: number;
}

// Plays events like a live host: events past the end of the game are simply never read.
export function playEvents(seed: Uint8Array, events: readonly InputEvent[]): Played {
  let state = stackRankingGame.init(seed);
  let next = 0;
  while (state.tick < stackRankingGame.maxTicks && !stackRankingGame.isOver(state)) {
    const start = next;
    while (next < events.length && events[next]!.tick === state.tick) next++;
    state = stackRankingGame.step(state, events.slice(start, next));
  }
  return { state, used: next };
}

export function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(`expected ok, got error: ${JSON.stringify(result.error)}`);
  return result.value;
}

// Rows are bottom-aligned: the last string is row 13. "#" is a shaft cell, "g" a grip cell.
export function boardFrom(rows: readonly string[]): Board {
  const pad = ROWS - rows.length;
  const cells: number[] = [];
  for (let y = 0; y < ROWS; y++) {
    const row = y < pad ? ".".repeat(COLS) : rows[y - pad]!;
    for (let x = 0; x < COLS; x++) {
      const c = row[x];
      cells.push(c === "#" ? CELL_SHAFT : c === "g" ? CELL_GRIP : 0);
    }
  }
  return cells;
}

export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}

export interface FakeContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly calls: string[];
  readonly texts: string[];
}

// Bun has no Path2D: the drawing kit builds its shapes with it, so tests get an inert one.
class FakePath2D {
  addPath(): void {}
  moveTo(): void {}
  lineTo(): void {}
  bezierCurveTo(): void {}
  quadraticCurveTo(): void {}
  arc(): void {}
  arcTo(): void {}
  ellipse(): void {}
  rect(): void {}
  roundRect(): void {}
  closePath(): void {}
}

const globals = globalThis as Record<string, unknown>;
if (typeof globals.Path2D === "undefined") globals.Path2D = FakePath2D;

export function fakeContext(): FakeContext {
  const calls: string[] = [];
  const texts: string[] = [];
  const gradient = { addColorStop: (): void => undefined };
  const record = (name: string, value: unknown) => (): unknown => {
    calls.push(name);
    return value;
  };
  const store: Record<string | symbol, unknown> = {
    fillText: (text: unknown) => {
      calls.push("fillText");
      texts.push(String(text));
    },
    measureText: (text: unknown) => ({ width: String(text).length * 8 }),
    createLinearGradient: record("createLinearGradient", gradient),
    createRadialGradient: record("createRadialGradient", gradient),
    getTransform: record("getTransform", { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  const ctx = new Proxy(store, {
    get: (target, prop) => (prop in target ? target[prop] : (..._args: unknown[]) => calls.push(String(prop))),
    set: (target, prop, value) => {
      target[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, texts };
}
