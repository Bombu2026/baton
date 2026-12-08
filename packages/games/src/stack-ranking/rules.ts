import { rngFromSeed, type GameDefinition, type InputEvent, type RngState } from "@baton/engine";
import {
  clearRows,
  collides,
  dropDistance,
  EMPTY_BOARD,
  lockPiece,
  rotated,
  shifted,
  spawnPiece,
  type ActivePiece,
  type Board,
} from "./rules-board";
import { drawBag } from "./rules-pieces";

export const CODE_LEFT = 1;
export const CODE_RIGHT = 2;
export const CODE_ROTATE = 3;
export const CODE_DROP = 4;

export const TICK_RATE = 60;
export const DURATION_TICKS = 90 * TICK_RATE;
export const MIN_EVENT_GAP_TICKS = 3;
export const MAX_EVENTS = 450;
// Proven in limits.test.ts: (450 drops + 5400 / 15 gravity locks) pieces, bag cells / 8 rows, 250 per row.
export const MAX_SCORE = 97_500;

export const LINE_SCORES: readonly number[] = Object.freeze([0, 100, 300, 600, 1000]);

export interface GravityTier {
  readonly fromTick: number;
  readonly interval: number;
}

const QUARTER_TICKS = DURATION_TICKS >> 2;

// One tier per fiscal quarter of 22.5 s. Ticks per row: the clock sets the pace, never the score.
export const GRAVITY_TIERS: readonly GravityTier[] = Object.freeze([
  { fromTick: 0, interval: 40 },
  { fromTick: QUARTER_TICKS, interval: 30 },
  { fromTick: 2 * QUARTER_TICKS, interval: 22 },
  { fromTick: 3 * QUARTER_TICKS, interval: 15 },
]);
export const MIN_GRAVITY_INTERVAL = 15;

export interface StackState {
  readonly tick: number;
  readonly rng: RngState;
  readonly board: Board;
  readonly piece: ActivePiece | null;
  readonly queue: readonly number[];
  readonly fallTimer: number;
  readonly score: number;
  readonly rows: number;
  readonly pieces: number;
  readonly over: boolean;
  readonly lastClearCount: number;
  readonly lastClearTick: number;
  readonly lastClearMask: number;
}

export interface NextPiece {
  readonly kind: number;
  readonly queue: readonly number[];
  readonly rng: RngState;
}

export function gravityInterval(tick: number): number {
  return GRAVITY_TIERS.reduce((interval, tier) => (tick >= tier.fromTick ? tier.interval : interval), GRAVITY_TIERS[0]!.interval);
}

export function quarterOf(tick: number): number {
  return GRAVITY_TIERS.filter((tier) => tick >= tier.fromTick).length;
}

// Pops the next piece. The queue is refilled with a fresh bag as soon as it empties,
// so a next piece is always known.
export function takeNext(queue: readonly number[], rng: RngState): NextPiece {
  const rest = queue.slice(1);
  if (rest.length > 0) return { kind: queue[0]!, queue: rest, rng };
  const drawn = drawBag(rng);
  return { kind: queue[0]!, queue: drawn.bag, rng: drawn.rng };
}

function spawnNext(state: StackState): StackState {
  const next = takeNext(state.queue, state.rng);
  const piece = spawnPiece(next.kind);
  const blocked = collides(state.board, piece);
  return { ...state, queue: next.queue, rng: next.rng, piece: blocked ? null : piece, over: blocked, fallTimer: 0 };
}

function settle(state: StackState, piece: ActivePiece): StackState {
  const locked = lockPiece(state.board, piece);
  const cleared = clearRows(locked.board);
  const filed =
    cleared.count > 0 ? { lastClearCount: cleared.count, lastClearTick: state.tick, lastClearMask: cleared.mask } : {};
  const scored: StackState = {
    ...state,
    ...filed,
    board: cleared.board,
    pieces: state.pieces + 1,
    rows: state.rows + cleared.count,
    score: state.score + LINE_SCORES[cleared.count]!,
  };
  return locked.overflow ? { ...scored, piece: null, over: true } : spawnNext(scored);
}

const moveTo = (state: StackState, piece: ActivePiece | null): StackState => (piece === null ? state : { ...state, piece });

function applyCode(state: StackState, code: number): StackState {
  const { board, piece } = state;
  if (piece === null) return state;
  switch (code) {
    case CODE_LEFT:
      return moveTo(state, shifted(board, piece, -1, 0));
    case CODE_RIGHT:
      return moveTo(state, shifted(board, piece, 1, 0));
    case CODE_ROTATE:
      return moveTo(state, rotated(board, piece));
    case CODE_DROP:
      return settle(state, { ...piece, y: piece.y + dropDistance(board, piece) });
    default:
      return state;
  }
}

function applyGravity(state: StackState): StackState {
  if (state.piece === null) return state;
  const fallTimer = state.fallTimer + 1;
  if (fallTimer < gravityInterval(state.tick)) return { ...state, fallTimer };
  const lower = shifted(state.board, state.piece, 0, 1);
  return lower === null ? settle(state, state.piece) : { ...state, piece: lower, fallTimer: 0 };
}

function initState(seed: Uint8Array): StackState {
  const first = drawBag(rngFromSeed(seed));
  return {
    tick: 0,
    rng: first.rng,
    board: EMPTY_BOARD,
    piece: spawnPiece(first.bag[0]!),
    queue: first.bag.slice(1),
    fallTimer: 0,
    score: 0,
    rows: 0,
    pieces: 0,
    over: false,
    lastClearCount: 0,
    lastClearTick: -1,
    lastClearMask: 0,
  };
}

const isOver = (state: StackState): boolean => state.over || state.tick >= DURATION_TICKS;

function step(state: StackState, events: readonly InputEvent[]): StackState {
  if (isOver(state)) return state;
  const acted = events.reduce((s, event) => applyCode(s, event.code), state);
  const fallen = applyGravity(acted);
  return { ...fallen, tick: fallen.tick + 1 };
}

function serialize(s: StackState): Int32Array {
  const p = s.piece;
  return Int32Array.from([
    s.tick,
    ...s.rng,
    s.over ? 1 : 0,
    s.score,
    s.rows,
    s.pieces,
    s.fallTimer,
    p === null ? -1 : p.kind,
    p === null ? 0 : p.rot,
    p === null ? 0 : p.x,
    p === null ? 0 : p.y,
    s.lastClearCount,
    s.lastClearTick,
    s.lastClearMask,
    s.queue.length,
    ...s.queue,
    ...s.board,
  ]);
}

export const stackRankingGame: GameDefinition<StackState> = {
  id: "stack-ranking",
  version: 1,
  tickRate: TICK_RATE,
  maxTicks: DURATION_TICKS,
  maxScore: MAX_SCORE,
  minEventGapTicks: MIN_EVENT_GAP_TICKS,
  maxEvents: MAX_EVENTS,
  init: initState,
  step,
  isOver,
  score: (state) => state.score,
  serialize,
};
