import { rngFromSeed, rngInt, type InputEvent, type RngState } from "@baton/engine";
import { clearRows, COLS, dropDistance, lockPiece, rotated, ROWS, shifted, type ActivePiece, type Board } from "./rules-board";
import {
  CODE_DROP,
  CODE_LEFT,
  CODE_RIGHT,
  CODE_ROTATE,
  MAX_EVENTS,
  MIN_EVENT_GAP_TICKS,
  stackRankingGame as game,
} from "./rules";

export interface BotRun {
  readonly events: readonly InputEvent[];
  readonly ticks: number;
  readonly score: number;
}

// reactTicks: pause before the first input on a new piece. gapTicks: pause between inputs.
// pieceTicks: the drop waits until the piece has been in play this long, which spreads the
// input budget over the whole game.
export interface BotStyle {
  readonly reactTicks: number;
  readonly gapTicks: number;
  readonly pieceTicks: number;
  readonly jitterTicks: number;
  readonly blunderPercent: number;
}

export const REFERENCE_STYLE: BotStyle = { reactTicks: 12, gapTicks: 5, pieceTicks: 56, jitterTicks: 0, blunderPercent: 0 };
export const NOISY_STYLE: BotStyle = { reactTicks: 18, gapTicks: 7, pieceTicks: 60, jitterTicks: 10, blunderPercent: 25 };

// Integer weights of a classic height / holes / rows heuristic, scaled by 1000, plus a
// squared penalty once the tallest column passes DANGER_HEIGHT.
const W_ROWS = 760;
const W_HEIGHT = 510;
const W_HOLES = 357;
const W_BUMPS = 184;
const W_DANGER = 1000;
const DANGER_HEIGHT = 7;
const OVERFLOW_VALUE = -1_000_000_000;
const BLUNDER_POOL = 5;
const PERCENT = 100;
const SIDES: readonly (readonly [dx: number, code: number])[] = [
  [-1, CODE_LEFT],
  [1, CODE_RIGHT],
];

interface Reach {
  readonly piece: ActivePiece;
  readonly codes: readonly number[];
}

interface Candidate {
  readonly codes: readonly number[];
  readonly value: number;
  readonly target: ActivePiece;
}

function columnHeights(board: Board): readonly number[] {
  return Array.from({ length: COLS }, (_, x) => {
    for (let y = 0; y < ROWS; y++) if (board[y * COLS + x] !== 0) return ROWS - y;
    return 0;
  });
}

function countHoles(board: Board, heights: readonly number[]): number {
  let holes = 0;
  for (let x = 0; x < COLS; x++) {
    for (let y = ROWS - heights[x]!; y < ROWS; y++) if (board[y * COLS + x] === 0) holes++;
  }
  return holes;
}

export function evaluateBoard(board: Board, rows: number): number {
  const heights = columnHeights(board);
  const total = heights.reduce((a, b) => a + b, 0);
  let bumps = 0;
  for (let x = 1; x < COLS; x++) bumps += Math.abs(heights[x]! - heights[x - 1]!);
  const peak = Math.max(...heights);
  const danger = peak > DANGER_HEIGHT ? (peak - DANGER_HEIGHT) * (peak - DANGER_HEIGHT) : 0;
  return W_ROWS * rows - W_HEIGHT * total - W_HOLES * countHoles(board, heights) - W_BUMPS * bumps - W_DANGER * danger;
}

// Every position reachable by turning first, then sliding sideways.
function reachable(board: Board, start: ActivePiece): readonly Reach[] {
  const out: Reach[] = [];
  let turned: ActivePiece | null = start;
  let turns: readonly number[] = [];
  for (let r = 0; r < 4 && turned !== null; r++) {
    out.push({ piece: turned, codes: turns });
    for (const [dx, code] of SIDES) {
      let codes = [...turns, code];
      for (let p = shifted(board, turned, dx, 0); p !== null; p = shifted(board, p, dx, 0)) {
        out.push({ piece: p, codes });
        codes = [...codes, code];
      }
    }
    turned = rotated(board, turned);
    turns = [...turns, CODE_ROTATE];
  }
  return out;
}

function candidates(board: Board, piece: ActivePiece): readonly Candidate[] {
  const scored = reachable(board, piece).map(({ piece: p, codes }) => {
    const locked = lockPiece(board, { ...p, y: p.y + dropDistance(board, p) });
    const cleared = clearRows(locked.board);
    const value = locked.overflow ? OVERFLOW_VALUE : evaluateBoard(cleared.board, cleared.count);
    return { codes: [...codes, CODE_DROP], value, target: p };
  });
  return scored.sort((a, b) => b.value - a.value || a.codes.length - b.codes.length);
}

export function bestPlan(board: Board, piece: ActivePiece): readonly number[] {
  return candidates(board, piece)[0]!.codes;
}

class Dice {
  constructor(private rng: RngState) {}
  roll(n: number): number {
    if (n <= 1) return 0;
    const draw = rngInt(this.rng, n);
    this.rng = draw.state;
    return draw.value;
  }
}

function pick(ranked: readonly Candidate[], style: BotStyle, dice: Dice): Candidate {
  if (dice.roll(PERCENT) >= style.blunderPercent) return ranked[0]!;
  return ranked[dice.roll(Math.min(BLUNDER_POOL, ranked.length))]!;
}

// The target placement is kept for the whole piece. Each input is replanned from the current
// position, since the piece keeps falling between two inputs.
function nextMove(board: Board, piece: ActivePiece, target: ActivePiece | null, style: BotStyle, dice: Dice): Candidate {
  const ranked = candidates(board, piece);
  const same = ranked.find((c) => target !== null && c.target.rot === target.rot && c.target.x === target.x);
  return same ?? pick(ranked, style, dice);
}

// Plays a full game like a steady human: a short reaction, the piece steered into place,
// then a drop once the piece has had its time. Inputs never exceed the engine limits.
export function playBot(seed: Uint8Array, botSeed: Uint8Array, style: BotStyle): BotRun {
  const dice = new Dice(rngFromSeed(botSeed));
  const gap = Math.max(style.gapTicks, MIN_EVENT_GAP_TICKS);
  const events: InputEvent[] = [];
  let state = game.init(seed);
  let target: ActivePiece | null = null;
  let seen = -1;
  let dropAt = 0;
  let nextAt = 0;
  while (!game.isOver(state)) {
    if (state.pieces !== seen) {
      seen = state.pieces;
      target = null;
      dropAt = state.tick + style.pieceTicks;
      nextAt = Math.max(nextAt, state.tick + style.reactTicks + dice.roll(style.jitterTicks));
    }
    let now: readonly InputEvent[] = [];
    if (state.piece !== null && state.tick >= nextAt && events.length < MAX_EVENTS) {
      const move = nextMove(state.board, state.piece, target, style, dice);
      const code = move.codes[0]!;
      target = move.target;
      if (code === CODE_DROP && state.tick < dropAt) {
        nextAt = dropAt;
      } else {
        now = [{ tick: state.tick, code, x: 0, y: 0 }];
        events.push(now[0]!);
        nextAt = state.tick + gap + dice.roll(style.jitterTicks);
      }
    }
    state = game.step(state, now);
  }
  return { events, ticks: state.tick, score: state.score };
}

const REFERENCE_BOT_SEED = new Uint8Array(32);

export function referenceBot(seed: Uint8Array): BotRun {
  return playBot(seed, REFERENCE_BOT_SEED, REFERENCE_STYLE);
}

export function noisyBot(seed: Uint8Array, botSeed: Uint8Array, blunderPercent = NOISY_STYLE.blunderPercent): BotRun {
  return playBot(seed, botSeed, { ...NOISY_STYLE, blunderPercent });
}
