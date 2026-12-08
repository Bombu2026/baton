import { stateHash, type GameDefinition } from "../core/game";
import type { InputEvent } from "../core/inputs";
import { stepsDue } from "./clock";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./constants";
import { EMPTY_GATE, gateInput, type InputGate } from "./input-gate";
import type { GameModule, GameRenderer, RenderFrame } from "./types";
import { fitViewport, toLogicalPoint, type Viewport } from "./viewport";

export interface FrameClock {
  now(): number;
  request(callback: (time: number) => void): number;
  cancel(handle: number): void;
}

export interface RunGameOptions<S> {
  readonly signal?: AbortSignal;
  readonly onFrame?: (state: S, tick: number) => void;
  readonly clock?: FrameClock;
  readonly devicePixelRatio?: () => number;
}

export interface RunResult {
  readonly events: InputEvent[];
  readonly ticks: number;
  readonly score: number;
  readonly stateHash: string;
}

// The only place allowed to read the wall clock and schedule frames.
const browserClock: FrameClock = {
  now: () => performance.now(),
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

const browserPixelRatio = (): number => globalThis.devicePixelRatio ?? 1;

const MAX_FRAME_DT_MS = 250;
const MAX_OUTRO_MS = 10_000;
const NO_INPUTS: readonly InputEvent[] = Object.freeze([]);

const outroLength = (ms: number | undefined): number =>
  ms !== undefined && ms > 0 ? Math.min(ms, MAX_OUTRO_MS) : 0;

function paint<S>(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, renderer: GameRenderer<S>, frame: RenderFrame<S>, ratio: number): Viewport {
  const rect = canvas.getBoundingClientRect();
  const vp = fitViewport(rect.width, rect.height, ratio);
  if (canvas.width !== vp.pixelWidth) canvas.width = vp.pixelWidth;
  if (canvas.height !== vp.pixelHeight) canvas.height = vp.pixelHeight;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, vp.pixelWidth, vp.pixelHeight);
  const k = vp.scale * vp.pixelRatio;
  ctx.setTransform(k, 0, 0, k, vp.offsetX * vp.pixelRatio, vp.offsetY * vp.pixelRatio);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.clip();
  if (renderer.drawFrame !== undefined) renderer.drawFrame(ctx, frame);
  else renderer.draw(ctx, frame.state, frame.tick);
  ctx.restore();
  return vp;
}

interface Progress<S> {
  readonly state: S;
  readonly tick: number;
  readonly consumed: number;
}

const isFinished = <S>(def: GameDefinition<S>, p: Progress<S>): boolean => p.tick >= def.maxTicks || def.isOver(p.state);

// Runs the ticks due and appends each new state to `produced`, for the renderer only.
function advance<S>(def: GameDefinition<S>, start: Progress<S>, gate: InputGate, steps: number, produced: S[]): Progress<S> {
  let p = start;
  for (let i = 0; i < steps && !isFinished(def, p); i++) {
    let end = p.consumed;
    while (end < gate.events.length && gate.events[end]!.tick === p.tick) end++;
    p = { state: def.step(p.state, gate.events.slice(p.consumed, end)), tick: p.tick + 1, consumed: end };
    produced.push(p.state);
  }
  return p;
}

type Settle = { resolve: (result: RunResult) => void; reject: (reason: unknown) => void };

// One run: fixed-step simulation, display frames on the real clock, an optional outro once over.
class GameLoop<S> {
  private readonly def: GameDefinition<S>;
  private readonly clock: FrameClock;
  private readonly renderer: GameRenderer<S>;
  private readonly outroMs: number;
  private readonly tickMs: number;
  private readonly origin: number;
  private readonly produced: S[] = [];
  private progress: Progress<S>;
  private previous: S;
  private gate: InputGate = EMPTY_GATE;
  private seenInputs = 0;
  private carryMs = 0;
  private last: number;
  private handle = 0;
  private finishedAt = Number.NaN;
  private result: RunResult | null = null;
  private viewport: Viewport;
  private detach: (() => void) | null;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly opts: RunGameOptions<S>;
  private readonly settle: Settle;

  constructor(module: GameModule<S>, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, seed: Uint8Array, opts: RunGameOptions<S>, settle: Settle) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.opts = opts;
    this.settle = settle;
    this.def = module.definition;
    this.clock = opts.clock ?? browserClock;
    this.renderer = module.createRenderer();
    this.outroMs = outroLength(this.renderer.outroMs);
    this.tickMs = 1000 / this.def.tickRate;
    this.origin = this.clock.now();
    this.last = this.origin;
    this.progress = { state: this.def.init(seed), tick: 0, consumed: 0 };
    this.previous = this.progress.state;
    this.viewport = this.paint(this.frameAt(this.origin, this.progress.state, 0));
    const toLogical = (x: number, y: number) => toLogicalPoint(this.canvas.getBoundingClientRect(), this.viewport, x, y);
    this.detach = module.attachInput(canvas, toLogical, (code, x, y) => {
      this.gate = gateInput(this.gate, this.def, this.progress.tick, code, x, y);
    });
    opts.signal?.addEventListener("abort", this.onAbort, { once: true });
    this.handle = this.clock.request(this.onFrame);
  }

  private readonly onFrame = (now: number): void => {
    const before = this.progress.state;
    this.produced.length = 0;
    if (Number.isNaN(this.finishedAt)) this.simulate(now, before);
    const dtMs = Math.min(MAX_FRAME_DT_MS, Math.max(0, now - this.last));
    this.last = now;
    this.viewport = this.paint(this.frameAt(now, before, dtMs));
    this.opts.onFrame?.(this.progress.state, this.progress.tick);
    const result = this.result;
    if (result === null || now - this.finishedAt < this.outroMs) {
      this.handle = this.clock.request(this.onFrame);
      return;
    }
    this.stop();
    this.settle.resolve(result);
  };

  private readonly onAbort = (): void => {
    this.stop();
    if (this.result === null) this.settle.reject(this.opts.signal?.reason);
    else this.settle.resolve(this.result);
  };

  private simulate(now: number, before: S): void {
    const due = stepsDue(this.carryMs + now - this.last, this.def.tickRate);
    this.carryMs = due.remainderMs;
    this.progress = advance(this.def, this.progress, this.gate, due.steps, this.produced);
    const n = this.produced.length;
    if (n > 0) this.previous = n >= 2 ? this.produced[n - 2]! : before;
    if (!isFinished(this.def, this.progress)) return;
    const { state, tick } = this.progress;
    this.finishedAt = now;
    this.closeInput();
    this.result = { events: [...this.gate.events], ticks: tick, score: this.def.score(state), stateHash: stateHash(this.def, state) };
  }

  private frameAt(now: number, before: S, dtMs: number): RenderFrame<S> {
    const finished = !Number.isNaN(this.finishedAt);
    return {
      state: this.progress.state,
      previous: this.previous,
      before,
      steps: this.produced,
      inputs: this.newInputs(),
      tick: this.progress.tick,
      alpha: finished ? 1 : Math.min(1, this.carryMs / this.tickMs),
      timeMs: now - this.origin,
      dtMs,
      finished,
      finishedForMs: finished ? now - this.finishedAt : 0,
    };
  }

  private newInputs(): readonly InputEvent[] {
    const events = this.gate.events;
    if (events.length === this.seenInputs) return NO_INPUTS;
    const fresh = events.slice(this.seenInputs);
    this.seenInputs = events.length;
    return fresh;
  }

  private paint(frame: RenderFrame<S>): Viewport {
    const ratio = (this.opts.devicePixelRatio ?? browserPixelRatio)();
    return paint(this.canvas, this.ctx, this.renderer, frame, ratio);
  }

  private closeInput(): void {
    this.detach?.();
    this.detach = null;
  }

  private stop(): void {
    this.clock.cancel(this.handle);
    this.closeInput();
    this.opts.signal?.removeEventListener("abort", this.onAbort);
  }
}

export function runGame<S>(module: GameModule<S>, canvas: HTMLCanvasElement, seed: Uint8Array, opts: RunGameOptions<S> = {}): Promise<RunResult> {
  const signal = opts.signal;
  if (signal?.aborted === true) return Promise.reject(signal.reason);
  const ctx = canvas.getContext("2d");
  if (ctx === null) return Promise.reject(new Error("runGame: 2d canvas context unavailable"));
  return new Promise((resolve, reject) => {
    new GameLoop(module, canvas, ctx, seed, opts, { resolve, reject });
  });
}
