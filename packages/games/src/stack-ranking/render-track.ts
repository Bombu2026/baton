import type { Rod } from "./render-baton";
import type { InputEvent, RenderFrame } from "@baton/engine";
import { boardRods, findLocked, inferMaterials, lockMaterials, matchesBoard, pieceRods, type Materials } from "./render-pieces";
import { COLS, lockPiece, ROWS, type ActivePiece, type Board } from "./rules-board";
import { CODE_DROP, CODE_LEFT, CODE_RIGHT, CODE_ROTATE, DURATION_TICKS, gravityInterval, quarterOf, TICK_RATE, type StackState } from "./rules";

// Display-side memory of a run: what the board looks like right now (it lags the rules by
// the length of a drop), which animations are running, and what just happened.
export const MOVE_MS = 110;
export const TURN_MS = 140;
export const FALL_MS = 95;
export const SPAWN_MS = 200;
const DROP_BASE_MS = 28;
const DROP_PER_ROW_MS = 6;
const DROP_MAX_MS = 100;
export const FLASH_MS = 90;
export const SLAM_MS = 230;
export const SETTLE_MS = 150;
export const CLEAR_MS = SLAM_MS + SETTLE_MS;
const TICK_MS = 1000 / TICK_RATE;
const BLOCKED_MS = 160;
const LAST_SECONDS = 10;

export interface Slide {
  readonly from: number;
  readonly at: number;
}

export interface Fall {
  readonly cells: readonly Rod[];
  readonly fromRow: number;
  readonly toRow: number;
  readonly at: number;
  readonly ms: number;
}

export interface Clear {
  readonly at: number;
  readonly mask: number;
  readonly count: number;
  /** Content of the filed rows just before they went, at their old rows. */
  readonly rows: readonly Rod[];
  /** Rows each displayed row still has to fall, by row. */
  readonly shifts: readonly number[];
}

export interface Landing {
  readonly at: number;
  readonly cells: readonly Rod[];
  readonly distance: number;
  readonly drop: boolean;
}

export interface Pending {
  readonly fall: Fall;
  readonly landing: Landing;
  readonly board: Board;
  readonly mats: Materials;
  readonly clear: Clear | null;
  readonly over: boolean;
}

export type EndKind = "full" | "time";

/** What the feel layer reacts to. Positions are art units. */
export type ViewEvent =
  | { readonly type: "move"; readonly dir: number; readonly piece: ActivePiece }
  | { readonly type: "turn"; readonly piece: ActivePiece }
  | { readonly type: "blocked"; readonly piece: ActivePiece }
  | { readonly type: "land"; readonly landing: Landing }
  | { readonly type: "clear"; readonly clear: Clear; readonly score: number }
  | { readonly type: "quarter"; readonly quarter: number }
  | { readonly type: "second"; readonly left: number }
  | { readonly type: "end"; readonly kind: EndKind; readonly score: number; readonly rows: number };

export class StackView {
  now = 0;
  board: Board = [];
  mats: Materials = new Uint8Array(COLS * ROWS);
  version = 0;
  slideX: Slide = { from: 0, at: -1e9 };
  slideY: Slide = { from: 0, at: -1e9 };
  turnAt = -1e9;
  blockedAt = -1e9;
  spawnAt = -1e9;
  pieceId = -1;
  pending: Pending | null = null;
  clear: Clear | null = null;
  landing: Landing | null = null;
  quarterAt = -1e9;
  quarter = 1;
  firstInputAt = Number.NaN;
  used = 0;
  endAt = Number.NaN;
  endKind: EndKind = "time";
  bestFiling = 0;
  tracked = false;
  private events: ViewEvent[] = [];
  private queue: InputEvent[] = [];
  private truth: Materials = new Uint8Array(COLS * ROWS);
  private truthBoard: Board = [];

  /** Syncs with a frame. Returns what happened since the previous one. */
  observe(frame: RenderFrame<StackState>): readonly ViewEvent[] {
    this.events = [];
    this.now = frame.timeMs;
    for (const input of frame.inputs) {
      this.noteInput(input);
      this.queue.push(input);
    }
    let prev = frame.before;
    if (!this.tracked || prev.board !== this.truthBoard) this.reset(prev);
    for (const next of frame.steps) {
      this.step(prev, next);
      prev = next;
    }
    if (frame.steps.length === 0 && frame.state.board !== this.truthBoard) this.reset(frame.state);
    this.resolve(frame.state);
    return this.events;
  }

  /** Display-only progress, for frames with no new tick. */
  private resolve(state: StackState): void {
    const p = this.pending;
    if (p !== null && this.now >= p.landing.at) this.impact(p);
    if (Number.isNaN(this.endAt) && (state.over || state.tick >= DURATION_TICKS) && this.pending === null) {
      this.endAt = this.now;
      this.endKind = state.over ? "full" : "time";
      this.events.push({ type: "end", kind: this.endKind, score: state.score, rows: state.rows });
    }
  }

  private reset(state: StackState): void {
    this.truthBoard = state.board;
    this.truth = matchesBoard(state.board, this.truth) && this.tracked ? this.truth : inferMaterials(state.board);
    this.show(state.board, this.truth);
    this.pending = null;
    this.clear = null;
    this.tracked = true;
    this.quarter = quarterOf(Math.min(state.tick, DURATION_TICKS - 1));
    this.adopt(state.piece, state.pieces);
  }

  private show(board: Board, mats: Materials): void {
    this.board = board;
    this.mats = mats;
    this.version++;
  }

  private adopt(piece: ActivePiece | null, id: number): void {
    if (piece === null) return;
    this.pieceId = id;
    this.slideX = { from: piece.x, at: -1e9 };
    this.slideY = { from: piece.y, at: -1e9 };
    this.turnAt = -1e9;
  }

  private noteInput(input: InputEvent): void {
    if (Number.isNaN(this.firstInputAt)) this.firstInputAt = this.now;
    if (input.code >= CODE_LEFT && input.code <= CODE_DROP) this.used |= 1 << input.code;
  }

  private step(prev: StackState, next: StackState): void {
    const codes = this.take(prev.tick);
    const locked = findLocked(prev, next);
    if (locked !== null) this.lock(prev, next, locked);
    else if (next.board !== prev.board) this.reset(next);
    else this.motion(prev, next, codes);
    this.clock(prev, next);
  }

  // Inputs applied by the step that starts at `tick`. A frame can report an input before
  // the tick that applies it has run, so they wait here.
  private take(tick: number): readonly number[] {
    const out: number[] = [];
    this.queue = this.queue.filter((e) => {
      if (e.tick === tick) out.push(e.code);
      return e.tick > tick;
    });
    return out;
  }

  private motion(prev: StackState, next: StackState, codes: readonly number[]): void {
    const a = prev.piece;
    const b = next.piece;
    if (a === null || b === null) return;
    const tried = codes.some((c) => c === CODE_LEFT || c === CODE_RIGHT || c === CODE_ROTATE);
    if (tried && b.x === a.x && b.rot === a.rot) {
      this.blockedAt = this.now;
      this.events.push({ type: "blocked", piece: b });
    }
    const vx = this.visualX(prev);
    if (b.x !== a.x) {
      this.slideX = { from: vx, at: this.now };
      this.events.push({ type: "move", dir: Math.sign(b.x - a.x), piece: b });
    }
    if (b.rot !== a.rot) {
      this.turnAt = this.now;
      this.events.push({ type: "turn", piece: b });
    }
    if (b.y !== a.y) this.slideY = { from: this.visualY(prev), at: this.now };
  }

  private lock(prev: StackState, next: StackState, piece: ActivePiece): void {
    if (this.pending !== null) this.impact(this.pending);
    this.completeClear();
    const before = prev.piece!;
    const distance = piece.y - before.y;
    const drop = distance > 0 || prev.fallTimer + 1 < gravityInterval(prev.tick);
    const fromRow = drop ? this.visualY(prev) : piece.y;
    const ms = drop ? Math.min(DROP_MAX_MS, DROP_BASE_MS + DROP_PER_ROW_MS * Math.max(0, piece.y - fromRow)) : 0;
    const cells = pieceRods({ ...piece, x: piece.x, y: 0 });
    const fall: Fall = { cells, fromRow, toRow: piece.y, at: this.now, ms };
    const landing: Landing = { at: this.now + ms, cells: pieceRods(piece), distance: Math.max(0, piece.y - fromRow), drop };
    const filed = next.lastClearTick === prev.tick && next.lastClearCount > 0 ? next.lastClearMask : 0;
    const mats = lockMaterials(this.truth, piece, filed);
    const clear = filed === 0 ? null : this.makeClear(prev.board, piece, filed, next.lastClearCount, landing.at);
    this.truth = matchesBoard(next.board, mats) ? mats : inferMaterials(next.board);
    this.truthBoard = next.board;
    this.pending = { fall, landing, board: next.board, mats: this.truth, clear, over: next.over };
    if (clear !== null) this.bestFiling = Math.max(this.bestFiling, clear.count);
    if (clear !== null) this.events.push({ type: "clear", clear, score: next.score - prev.score });
    if (next.piece !== null) {
      this.adopt(next.piece, next.pieces);
      this.spawnAt = this.now;
    }
  }

  private makeClear(board: Board, piece: ActivePiece, mask: number, count: number, at: number): Clear {
    const pre = lockPiece(board, piece).board;
    const preMats = lockMaterials(this.truth, piece, 0);
    const rows: Rod[] = [];
    for (let y = 0; y < ROWS; y++) if ((mask >> y) & 1) rows.push(...boardRods(pre, preMats, y, y + 1));
    const shifts = new Array<number>(ROWS).fill(0);
    let below = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if ((mask >> y) & 1) below++;
      else if (y + below < ROWS) shifts[y + below] = below;
    }
    return { at, mask, count, rows, shifts };
  }

  private impact(p: Pending): void {
    this.pending = null;
    this.show(p.board, p.mats);
    this.landing = p.landing;
    this.clear = p.clear;
    this.events.push({ type: "land", landing: p.landing });
  }

  private completeClear(): void {
    if (this.clear !== null && this.now - this.clear.at < CLEAR_MS) this.clear = { ...this.clear, at: this.now - CLEAR_MS };
  }

  private clock(prev: StackState, next: StackState): void {
    const q = quarterOf(Math.min(next.tick, DURATION_TICKS - 1));
    if (q > this.quarter && next.tick < DURATION_TICKS) {
      this.quarterAt = this.now;
      this.events.push({ type: "quarter", quarter: q });
    }
    this.quarter = q;
    const left = (t: number): number => Math.ceil((DURATION_TICKS - t) / TICK_RATE);
    if (left(next.tick) < left(prev.tick) && left(next.tick) <= LAST_SECONDS && left(next.tick) > 0) {
      this.events.push({ type: "second", left: left(next.tick) });
    }
  }

  /** Column of the active piece on screen, sliding towards its real column. */
  visualX(state: StackState): number {
    const p = state.piece;
    if (p === null) return 0;
    const t = (this.now - this.slideX.at) / MOVE_MS;
    return t >= 1 ? p.x : this.slideX.from + (p.x - this.slideX.from) * backOut(Math.max(0, t));
  }

  visualY(state: StackState): number {
    const p = state.piece;
    if (p === null) return 0;
    const t = (this.now - this.slideY.at) / FALL_MS;
    return t >= 1 ? p.y : this.slideY.from + (p.y - this.slideY.from) * cubicOut(Math.max(0, t));
  }

  /** Remaining quarter turn of the spin, in radians (0 when settled). */
  turnAngle(): number {
    const t = (this.now - this.turnAt) / TURN_MS;
    return t >= 1 ? 0 : -(Math.PI / 2) * (1 - backOut(Math.max(0, t)));
  }

  /** Sideways shake of a refused move or turn, in art units. */
  blockedOffset(): number {
    const t = (this.now - this.blockedAt) / BLOCKED_MS;
    return t >= 1 || t < 0 ? 0 : 12 * Math.sin(t * Math.PI * 4) * (1 - t);
  }

  /** Elapsed display ms since a tick, for state-driven effects when nothing was tracked. */
  static ticksToMs(ticks: number, alpha: number): number {
    return (ticks + alpha) * TICK_MS;
  }
}

export const cubicOut = (t: number): number => 1 - (1 - t) * (1 - t) * (1 - t);
export const cubicIn = (t: number): number => t * t * t;
export function backOut(t: number, s = 1.9): number {
  const u = t - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}
