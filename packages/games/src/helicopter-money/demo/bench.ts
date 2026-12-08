// Render bench for Helicopter Money. Plays a scripted run through the renderer exactly as the host
// would, and freezes the canvas on the frame the URL asks for. Seeded, silent, deterministic.
//
//   ?scenario=perfect&moment=centered&nth=3&offset=4   a few ticks after the 3rd centered pass
//   ?scenario=partition&moment=end&ms=2600            2.6 s into the outro of a crash
//   ?scenario=idle&moment=tick&value=90                the ready screen
//   ?mode=perf                                         paints every frame and reports the cost

import { LOGICAL_HEIGHT, LOGICAL_WIDTH, type RenderFrame } from "@baton/engine";
import { loadArtFonts } from "@baton/art";
import { createHeliRenderer, type HeliRenderer } from "../render";
import type { HeliState } from "../rules";
import { framesOf } from "./frames";
import { benchParts } from "./parts";
import { buildScenario, momentTick, seedFor, type MomentName, type ScenarioName } from "./scenarios";

declare global {
  interface Window {
    __status?: string;
    __report?: string;
  }
}

const params = new URLSearchParams(location.search);
const num = (key: string, fallback: number): number => {
  const v = Number(params.get(key));
  return params.has(key) && Number.isFinite(v) ? v : fallback;
};

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setup(canvas: HTMLCanvasElement, scale: number): CanvasRenderingContext2D {
  canvas.width = LOGICAL_WIDTH * scale;
  canvas.height = LOGICAL_HEIGHT * scale;
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("bench: no 2d context");
  return ctx;
}

// Same transform and clip as the host's paint().
function paint(ctx: CanvasRenderingContext2D, renderer: HeliRenderer, frame: RenderFrame<HeliState>, scale: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.clip();
  renderer.paint(ctx, frame);
  ctx.restore();
}

function percentile(sorted: readonly number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
}

async function main(): Promise<void> {
  const fontBase = params.get("fonts");
  if (fontBase !== null) await loadArtFonts(fontBase).catch(() => undefined);
  const canvas = document.querySelector("canvas");
  if (canvas === null) throw new Error("bench: no canvas");
  const scale = num("scale", 3);
  const ctx = setup(canvas, scale);
  const scenario = buildScenario((params.get("scenario") ?? "perfect") as ScenarioName, seedFor(params.get("seed") ?? "day-1"));
  const renderer = createHeliRenderer({ sound: null, haptics: null, random: seeded(num("rng", 7)), reducedMotion: params.get("reduced") === "1" });
  const frames = framesOf({ states: scenario.states, events: scenario.events, fps: num("fps", 60), outroMs: renderer.outroMs });

  if (params.get("mode") === "parts") {
    window.__report = benchParts(ctx, scale / 3);
    window.__status = "done";
    return;
  }

  if (params.get("mode") === "perf") {
    // A one-pixel read forces the canvas to rasterise, so the cost includes the drawing itself
    // and not only the JavaScript that records it.
    const flush = params.get("flush") !== "0";
    const costs: number[] = [];
    for (const frame of frames) {
      const t0 = performance.now();
      renderer.update(frame);
      paint(ctx, renderer, frame, scale);
      if (flush) ctx.getImageData(0, 0, 1, 1);
      costs.push(performance.now() - t0);
    }
    const sorted = [...costs].sort((a, b) => a - b);
    const mean = costs.reduce((s, c) => s + c, 0) / costs.length;
    const f = (v: number): string => v.toFixed(2);
    window.__report = `flush=${flush} frames=${costs.length} mean=${f(mean)}ms p50=${f(percentile(sorted, 0.5))} p95=${f(percentile(sorted, 0.95))} p99=${f(percentile(sorted, 0.99))} max=${f(percentile(sorted, 1))}`;
    window.__status = "done";
    return;
  }

  const moment = (params.get("moment") ?? "tick") as MomentName;
  const at = momentTick(scenario, moment, num("nth", 1), num("value", 0));
  if (at === null) {
    window.__status = `no such moment: ${moment} #${num("nth", 1)}`;
    return;
  }
  if (params.get("mode") === "strip") {
    const y = (scenario.states[at]?.y ?? 0) / 256;
    await filmStrip(canvas, ctx, renderer, frames, at, scale, y);
    return;
  }
  const target = at + num("offset", 0);
  const outroAt = moment === "end" ? num("ms", 0) : -1;
  let shown: RenderFrame<HeliState> | null = null;
  for (const frame of frames) {
    renderer.update(frame);
    const reached = outroAt >= 0 ? frame.finished && frame.finishedForMs >= outroAt : frame.tick >= target;
    if (reached) {
      shown = frame;
      break;
    }
  }
  if (shown === null) {
    window.__status = "target frame not reached";
    return;
  }
  paint(ctx, renderer, shown, scale);
  const s = shown.state;
  window.__report = `tick=${shown.tick} phase=${s.phase} y=${(s.y / 256).toFixed(1)} vy=${s.vy} passes=${s.passes} score=${s.score} crash=${s.crashCause} outro=${shown.finishedForMs.toFixed(0)}ms`;
  window.__status = "done";
}

// Several frames of one moment side by side, cropped around the action: `offsets` in ticks after
// the moment (the outro continues the count at 60 per second), `crop` as x,y,w,h in art units.
async function filmStrip(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  renderer: HeliRenderer,
  frames: Iterable<RenderFrame<HeliState>>,
  at: number,
  scale: number,
  ceoY: number,
): Promise<void> {
  const offsets = (params.get("offsets") ?? "0,1,2,4,6,9,14,20").split(",").map(Number);
  const auto = [60, Math.max(192, Math.min(1776 - 620, ceoY * 3 - 330)), 480, 620];
  const [cx, cy, cw, ch] = (params.has("crop") ? params.get("crop")!.split(",").map(Number) : auto) as [number, number, number, number];
  const k = scale / 3;
  const strip = document.createElement("canvas");
  strip.width = Math.round(cw * k) * offsets.length + 8 * (offsets.length - 1);
  strip.height = Math.round(ch * k) + 34;
  const out = strip.getContext("2d");
  if (out === null) throw new Error("bench: no strip context");
  out.fillStyle = "#0a1c15";
  out.fillRect(0, 0, strip.width, strip.height);
  out.font = "700 22px Manrope, sans-serif";
  out.fillStyle = "#8af0b4";
  let i = 0;
  for (const frame of frames) {
    renderer.update(frame);
    const position = frame.tick - at + frame.finishedForMs / (1000 / 60);
    while (i < offsets.length && position >= offsets[i]!) {
      paint(ctx, renderer, frame, scale);
      const x = i * (Math.round(cw * k) + 8);
      out.drawImage(canvas, cx * k, cy * k, cw * k, ch * k, x, 34, Math.round(cw * k), Math.round(ch * k));
      out.fillText(`+${offsets[i]}`, x + 8, 25);
      i++;
    }
    if (i >= offsets.length) break;
  }
  canvas.width = strip.width;
  canvas.height = strip.height;
  canvas.style.width = `${strip.width}px`;
  canvas.style.height = `${strip.height}px`;
  canvas.getContext("2d")?.drawImage(strip, 0, 0);
  window.__report = `strip of ${i} frames`;
  window.__status = "done";
}

main().catch((error: unknown) => {
  window.__status = `error: ${error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error)}`;
});
