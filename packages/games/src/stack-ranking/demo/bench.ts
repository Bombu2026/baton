// Render bench: plays a seed with a bot, frame by frame at 60 fps, and freezes the picture at a
// chosen moment. `?at=` names the moment (start, first, half, land, clear1..4, last, end,
// full) or a tick; `&ms=` keeps playing that long after it; `&bot=noisy&blunder=` fills the
// cabinet; `&perf=1` measures the paint cost over 300 frames.
import { loadArtFonts } from "@baton/art";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, sha256, utf8, type InputEvent, type RenderFrame } from "@baton/engine";
import { noisyBot, referenceBot } from "../bot";
import { createStackRenderer } from "../render";
import { stackHeight } from "../render-pieces";
import { stackRankingGame as game, type StackState } from "../rules";
import { partCosts } from "./parts";

declare global {
  interface Window {
    __status?: string;
    __report?: string;
  }
}

const TICK_MS = 1000 / 60;
const params = new URLSearchParams(location.search);
const label = params.get("seed") ?? "bench";
const seed = sha256(utf8(`stack-ranking/bench/${label}`));

function seeded(n: number): () => number {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function botEvents(): readonly InputEvent[] {
  if (params.get("bot") === "noisy") return noisyBot(seed, sha256(utf8(`bot/${label}`)), Number(params.get("blunder") ?? "60")).events;
  return referenceBot(seed).events;
}

function playAll(events: readonly InputEvent[]): StackState[] {
  const states = [game.init(seed)];
  let s = states[0]!;
  let i = 0;
  while (!game.isOver(s) && s.tick < game.maxTicks) {
    const now: InputEvent[] = [];
    while (i < events.length && events[i]!.tick === s.tick) now.push(events[i++]!);
    s = game.step(s, now);
    states.push(s);
  }
  return states;
}

function findTick(states: readonly StackState[], at: string): number {
  const last = states.length - 1;
  const first = (test: (s: StackState, i: number) => boolean): number => {
    const i = states.findIndex(test);
    return i < 0 ? last : i;
  };
  if (/^\d+$/.test(at)) return Math.min(last, Number(at));
  const clear = /^clear(\d)$/.exec(at);
  if (clear) return first((s, i) => i > 0 && s.lastClearCount === Number(clear[1]) && s.lastClearTick === i - 1);
  switch (at) {
    case "start":
      return 0;
    case "first":
      return 70;
    case "half":
      return first((s) => stackHeight(s.board) >= 7);
    case "danger":
      return first((s) => stackHeight(s.board) >= 11 && !s.over);
    case "land":
      return first((s, i) => i > 200 && s.pieces > (states[i - 1]?.pieces ?? 0));
    case "move":
      return first((s, i) => i > 300 && s.pieces === states[i - 1]?.pieces && s.piece !== null && s.piece.x !== states[i - 1]?.piece?.x);
    case "turn":
      return first((s, i) => i > 300 && s.pieces === states[i - 1]?.pieces && s.piece !== null && s.piece.rot !== states[i - 1]?.piece?.rot);
    case "last":
      return Math.min(last, game.maxTicks - 5 * 60 + 2);
    default:
      return last;
  }
}

function frameOf(states: readonly StackState[], tick: number, inputs: readonly InputEvent[], timeMs: number, extraMs: number): RenderFrame<StackState> {
  const state = states[tick]!;
  const before = states[Math.max(0, tick - 1)]!;
  const finished = game.isOver(state) || state.tick >= game.maxTicks;
  return {
    state,
    previous: before,
    before: extraMs > 0 ? state : before,
    steps: tick === 0 || extraMs > 0 ? [] : [state],
    inputs,
    tick,
    alpha: 0,
    timeMs,
    dtMs: TICK_MS,
    finished,
    finishedForMs: finished ? extraMs : 0,
  };
}

// Paint cost over the last 300 ticks before `end`, on a fresh renderer fed every frame.
// "per frame" flushes after each frame (worst case with spikes), "amortized" flushes once.
function measure(paint: (r: ReturnType<typeof createStackRenderer>, f: RenderFrame<StackState>, flush: boolean) => void, states: readonly StackState[], byTick: ReadonlyMap<number, InputEvent[]>, end: number): string {
  const n = Math.min(300, end);
  const run = (flush: boolean): number[] => {
    const r = createStackRenderer({ sound: null, haptics: null, random: seeded(9) });
    for (let t = 0; t < end - n; t++) r.observe(frameOf(states, t, byTick.get(t) ?? [], t * TICK_MS, 0));
    const costs: number[] = [];
    for (let t = end - n; t < end; t++) {
      const f = frameOf(states, t, byTick.get(t) ?? [], t * TICK_MS, 0);
      const start = performance.now();
      r.observe(f);
      paint(r, f, flush);
      costs.push(performance.now() - start);
    }
    return costs;
  };
  const each = run(true).sort((a, b) => a - b);
  const start = performance.now();
  const total = run(false);
  paint(createStackRenderer({ sound: null, haptics: null }), frameOf(states, end, [], end * TICK_MS, 0), true);
  const amortized = (performance.now() - start - 0) / n;
  const mean = each.reduce((a, b) => a + b, 0) / each.length;
  const p95 = each[Math.floor(each.length * 0.95)] ?? 0;
  return `per frame ${mean.toFixed(2)} ms mean, ${p95.toFixed(2)} ms p95; amortized ${amortized.toFixed(2)} ms (${total.length} frames, 1080x1920)`;
}

async function main(): Promise<void> {
  await loadArtFonts("../../../../../apps/site/public/fonts/");
  const canvas = document.querySelector("canvas")!;
  canvas.width = LOGICAL_WIDTH * 3;
  canvas.height = LOGICAL_HEIGHT * 3;
  const ctx = canvas.getContext("2d")!;
  const events = botEvents();
  const states = playAll(events);
  const target = findTick(states, params.get("at") ?? "start");
  const extra = Number(params.get("ms") ?? "0");
  const end = Math.min(states.length - 1, target + Math.round(extra / TICK_MS));
  const overrun = Math.max(0, target * TICK_MS + extra - end * TICK_MS);
  const renderer = createStackRenderer({ sound: null, haptics: null, random: seeded(7) });
  const byTick = new Map<number, InputEvent[]>();
  for (const e of events) byTick.set(e.tick + 1, [...(byTick.get(e.tick + 1) ?? []), e]);
  for (let t = 0; t <= end; t++) renderer.observe(frameOf(states, t, byTick.get(t) ?? [], t * TICK_MS, 0));
  let time = end * TICK_MS;
  for (let ms = TICK_MS; ms <= overrun; ms += TICK_MS) {
    time += TICK_MS;
    renderer.observe(frameOf(states, end, [], time, ms));
  }
  const paint = (r: ReturnType<typeof createStackRenderer>, frame: RenderFrame<StackState>, flush = true): void => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(3, 0, 0, 3, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.clip();
    r.paint(ctx, frame);
    ctx.restore();
    if (flush) ctx.getImageData(0, 0, 1, 1);
  };
  const lastFrame = frameOf(states, end, [], time, overrun);
  paint(renderer, lastFrame);
  const s = states[end]!;
  const report = [`tick ${end}`, `score ${s.score}`, `rows ${s.rows}`, `height ${stackHeight(s.board)}`];
  if (params.get("perf") === "1") report.push(measure(paint, states, byTick, end));
  if (params.get("parts") === "1") report.push(partCosts(ctx));
  if (params.get("perf") === "1") {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    report.push(`raster ${gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "unknown"}`);
  }
  window.__report = report.join(" | ");
  window.__status = "done";
}

main().catch((error: unknown) => {
  window.__status = `error: ${error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error)}`;
});
