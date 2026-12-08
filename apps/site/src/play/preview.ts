import { fitViewport, LOGICAL_HEIGHT, LOGICAL_WIDTH, sha256, utf8, type GameRenderer, type RenderFrame } from '@baton/engine';
import { getHostedGame } from '@baton/games';

// The game behind the start invitation: its first state, drawn by its own renderer and kept
// moving (idle motion only, no tick ever runs), so the stage shows the game alive and not a
// poster. Display only: this state never reaches a replay.

const PREVIEW_SEED = sha256(utf8('baton-daily/preview'));
const NO_STEPS: readonly never[] = Object.freeze([]);
const MAX_DT_MS = 100;

export interface PreviewOptions {
  /** False paints one frame and stops: reduced motion. */
  readonly animate: boolean;
}

export interface Preview {
  stop(): void;
}

const STOPPED: Preview = { stop: () => undefined };

function idleFrame(state: unknown, timeMs: number, dtMs: number): RenderFrame<unknown> {
  return { state, previous: state, before: state, steps: NO_STEPS, inputs: NO_STEPS, tick: 0, alpha: 0, timeMs, dtMs, finished: false, finishedForMs: 0 };
}

interface Box {
  readonly width: number;
  readonly height: number;
}

// Same transform and clip as the engine's host, so the preview and the run line up exactly.
function paint(canvas: HTMLCanvasElement | OffscreenCanvas, ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, renderer: GameRenderer<unknown>, frame: RenderFrame<unknown>, box: Box): void {
  const vp = fitViewport(box.width, box.height, globalThis.devicePixelRatio ?? 1);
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
  const target = ctx as CanvasRenderingContext2D;
  if (renderer.drawFrame !== undefined) renderer.drawFrame(target, frame);
  else renderer.draw(target, frame.state, 0);
  ctx.restore();
}

/**
 * Paints one idle frame of `gameId`, at the size of `box`, on a canvas nobody sees. The games
 * keep their painted layers per pixel density for the whole page, so the next run finds its
 * decor ready and its first frame costs no more than the others. Display only.
 */
export function prepareLayers(gameId: string, box: Box): void {
  const module = getHostedGame(gameId);
  if (module === undefined || box.width <= 0 || box.height <= 0 || typeof OffscreenCanvas !== 'function') return;
  const canvas = new OffscreenCanvas(1, 1);
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  const state = module.definition.init(PREVIEW_SEED);
  try {
    paint(canvas, ctx, module.createRenderer(), idleFrame(state, 0, 0), box);
  } catch {
    // The renderer is not the site's: a failed warm-up only means the next first frame paints it all.
  }
}

/**
 * Runs the hosted renderer of `gameId` on `canvas` until stopped. It pauses while the canvas is
 * off screen. The renderer is not the site's: the first frame that throws stops the preview and
 * leaves the frame plain, and the game still starts on the first tap.
 */
export function livePreview(canvas: HTMLCanvasElement, gameId: string, options: PreviewOptions): Preview {
  const module = getHostedGame(gameId);
  const ctx = canvas.getContext('2d');
  if (module === undefined || ctx === null) return STOPPED;
  const renderer = module.createRenderer();
  const state = module.definition.init(PREVIEW_SEED);
  let handle = 0;
  let stopped = false;
  let visible = true;
  let origin = Number.NaN;
  let last = 0;

  const fail = (): void => {
    stop();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  const frame = (now: number): void => {
    handle = 0;
    if (stopped) return;
    if (Number.isNaN(origin)) origin = now;
    const dt = last === 0 ? 0 : Math.min(MAX_DT_MS, now - last);
    last = now;
    try {
      paint(canvas, ctx, renderer, idleFrame(state, now - origin, dt), canvas.getBoundingClientRect());
    } catch {
      fail();
      return;
    }
    if (options.animate && visible) handle = requestAnimationFrame(frame);
  };
  const observer = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    if (visible && handle === 0 && !stopped && options.animate) {
      last = 0;
      handle = requestAnimationFrame(frame);
    }
  });
  const stop = (): void => {
    stopped = true;
    observer.disconnect();
    if (handle !== 0) cancelAnimationFrame(handle);
    handle = 0;
  };
  observer.observe(canvas);
  handle = requestAnimationFrame(frame);
  return { stop };
}
