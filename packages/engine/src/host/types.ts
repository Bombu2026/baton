import type { GameDefinition } from "../core/game";
import type { InputEvent } from "../core/inputs";

/**
 * Everything a renderer needs to animate between ticks. Display only: the times and the alpha
 * come from the real clock and must never reach the rules.
 */
export interface RenderFrame<S> {
  /** Latest simulated state. */
  readonly state: S;
  /** State one tick before `state`. Draw lerp(previous, state, alpha) for motion smoother than the tick rate. */
  readonly previous: S;
  /** State shown by the previous frame. With `steps` it gives every tick-to-tick transition of this frame. */
  readonly before: S;
  /** States produced by the ticks run since the previous frame, oldest first. Valid during the call only. */
  readonly steps: readonly S[];
  /** Inputs accepted since the previous frame, in order. */
  readonly inputs: readonly InputEvent[];
  readonly tick: number;
  /** Fraction of the next tick already elapsed, in [0, 1). It is 1 once the game has ended. */
  readonly alpha: number;
  /** Real milliseconds since the loop started. */
  readonly timeMs: number;
  /** Real milliseconds since the previous frame, at most 250. */
  readonly dtMs: number;
  readonly finished: boolean;
  /** Milliseconds since the game ended, 0 while it runs. */
  readonly finishedForMs: number;
}

export interface GameRenderer<S> {
  draw(ctx: CanvasRenderingContext2D, state: S, tick: number): void;
  /** Optional. When present the host calls it on every display frame instead of draw. */
  drawFrame?(ctx: CanvasRenderingContext2D, frame: RenderFrame<S>): void;
  /**
   * Optional. Milliseconds to keep painting after the game ends, input closed and no tick run,
   * before the run resolves. Capped at 10 s.
   */
  readonly outroMs?: number;
}

// Coordinates are logical (360 x 640). The host rounds them to integers before recording.
export type EmitInput = (code: number, x: number, y: number) => void;

export interface GameMeta {
  readonly title: string;
  readonly tagline: string;
  readonly howToPlay: readonly string[];
}

export interface GameModule<S> {
  readonly definition: GameDefinition<S>;
  readonly meta: GameMeta;
  createRenderer(): GameRenderer<S>;
  attachInput(
    target: HTMLElement,
    toLogical: (clientX: number, clientY: number) => { x: number; y: number },
    emit: EmitInput,
  ): () => void;
}
