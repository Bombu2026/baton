// Render bench: plays Pass the Baton with a scripted robot, one display frame per tick, and
// freezes on the frame asked by the URL. Used for screenshots and frame costs.
//
//   ?seed=3                    seed index (sha256 of "pass-the-baton/bench/<n>")
//   &plan=0,2,-5,x,-90         tap offset from the ideal tick for each leg; x = no tap (overrun)
//                              legs past the list reuse its last entry
//   &tick=40                   stop on that tick, or
//   &leg=4&rel=-30             stop 30 ticks before leg 4's ideal tick, or
//   &leg=4&after=3             stop 3 ticks after leg 4 ends, or
//   &end=2500                  play to the end, then 2.5 s of outro
//   &alpha=0.5                 interpolation alpha of the last frame
//   &strip=8&every=3           contact sheet: 8 frames, one every 3 ticks, from the stop on
//   &sync=1                    also report the amortised cost with rasterising (one pixel read back at the end)

import { LOGICAL_HEIGHT, LOGICAL_WIDTH, sha256, utf8, type InputEvent, type RenderFrame } from "@baton/engine";
import { loadArtFonts, seeded } from "@baton/art";
import { createPassRenderer } from "../render";
import { idealTick, legActive, passTheBatonGame as game, type PassState } from "../rules";
import { TAP } from "../rules-scoring";

declare global {
  interface Window {
    __status?: string;
    __report?: string;
  }
}

const FRAME_MS = 1000 / 60;
const DPR = 3;
const WARMUP_FRAMES = 5;
const MAX_FRAMES = 6000;

type Plan = readonly (number | null)[];

function parsePlan(raw: string | null): Plan {
  if (raw === null || raw.trim() === "") return [0];
  return raw.split(",").map((s) => (s.trim() === "x" ? null : Number.parseInt(s, 10)));
}

const offsetFor = (plan: Plan, leg: number): number | null => (leg < plan.length ? (plan[leg] ?? null) : (plan[plan.length - 1] ?? null));

function tapsAt(state: PassState, plan: Plan): readonly InputEvent[] {
  if (!legActive(state)) return [];
  const offset = offsetFor(plan, state.pass);
  if (offset === null) return [];
  const at = Math.max(state.legStart + 1, idealTick(state) + offset);
  return state.tick === at ? [{ tick: state.tick, code: TAP, x: 180, y: 420 }] : [];
}

interface Stop {
  readonly done: (s: PassState) => boolean;
  readonly outroMs: number;
}

function stopOf(p: URLSearchParams): Stop {
  const num = (k: string): number | null => (p.has(k) ? Number(p.get(k)) : null);
  const tick = num("tick");
  const leg = num("leg");
  const rel = num("rel");
  const after = num("after");
  const end = num("end");
  if (tick !== null) return { done: (s) => s.tick >= tick, outroMs: 0 };
  if (leg !== null && rel !== null) return { done: (s) => s.pass === leg && legActive(s) && s.tick === idealTick(s) + rel, outroMs: 0 };
  if (leg !== null && after !== null) return { done: (s) => s.pass === leg + 1 && s.lastResolvedAt >= 0 && s.tick - s.lastResolvedAt === after, outroMs: 0 };
  return { done: (s) => game.isOver(s), outroMs: end ?? 3000 };
}

function frameOf(before: PassState, state: PassState, inputs: readonly InputEvent[], index: number, finishedForMs: number, alpha = 0): RenderFrame<PassState> {
  return {
    state,
    previous: before,
    before,
    steps: before === state ? [] : [state],
    inputs,
    tick: state.tick,
    alpha,
    timeMs: index * FRAME_MS,
    dtMs: FRAME_MS,
    finished: game.isOver(state),
    finishedForMs,
  };
}

function percentile(sorted: readonly number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))] ?? 0;
}

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  await loadArtFonts("../../../../../apps/site/public/fonts/");
  const canvas = document.querySelector("canvas");
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) throw new Error("no canvas");
  canvas.width = LOGICAL_WIDTH * DPR;
  canvas.height = LOGICAL_HEIGHT * DPR;
  const seedIndex = Number(params.get("seed") ?? "1");
  const renderer = createPassRenderer({ sound: null, haptics: null, random: seeded(seedIndex * 7919 + 13), reducedMotion: false });
  const plan = parsePlan(params.get("plan"));
  const sync = params.get("sync") === "1";
  const stop = stopOf(params);
  const costs: number[] = [];
  const paint = (frame: RenderFrame<PassState>): void => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.clip();
    const t0 = performance.now();
    renderer.drawFrame?.(ctx, frame);
    costs.push(performance.now() - t0);
    ctx.restore();
  };
  let state = game.init(sha256(utf8(`pass-the-baton/bench/${seedIndex}`)));
  const started = performance.now();
  let index = 0;
  paint(frameOf(state, state, [], index++, 0));
  while (!stop.done(state) && !game.isOver(state) && index < MAX_FRAMES) {
    const taps = tapsAt(state, plan);
    const next = game.step(state, taps);
    paint(frameOf(state, next, taps, index++, 0));
    state = next;
  }
  let outro = 0;
  for (let ms = FRAME_MS; ms <= stop.outroMs && game.isOver(state); ms += FRAME_MS) paint(frameOf(state, state, [], index++, (outro = ms)));
  const alpha = Number(params.get("alpha") ?? "0");
  if (alpha > 0) paint({ ...frameOf(state, state, [], index++, 0, alpha), dtMs: 0 });
  const strip = Number(params.get("strip") ?? "0");
  if (strip > 0) {
    const every = Math.max(1, Number(params.get("every") ?? "2"));
    const cols = Math.min(4, strip);
    const sheet = document.createElement("canvas");
    sheet.width = cols * LOGICAL_WIDTH;
    sheet.height = Math.ceil(strip / cols) * LOGICAL_HEIGHT;
    const sctx = sheet.getContext("2d");
    if (!sctx) throw new Error("no sheet context");
    for (let k = 0; k < strip; k++) {
      sctx.drawImage(canvas, (k % cols) * LOGICAL_WIDTH, Math.floor(k / cols) * LOGICAL_HEIGHT, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      for (let n = 0; n < every; n++) {
        if (game.isOver(state)) {
          outro += FRAME_MS;
          paint(frameOf(state, state, [], index++, outro));
          continue;
        }
        const taps = tapsAt(state, plan);
        const next = game.step(state, taps);
        paint(frameOf(state, next, taps, index++, 0));
        state = next;
      }
    }
    canvas.width = sheet.width;
    canvas.height = sheet.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(sheet, 0, 0);
  }
  if (sync) ctx.getImageData(0, 0, 1, 1);
  const amortised = sync ? ` | amortised with raster ${((performance.now() - started) / Math.max(1, costs.length)).toFixed(2)} ms/frame` : "";
  const sorted = costs.slice(WARMUP_FRAMES).sort((a, b) => a - b);
  const mean = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length);
  window.__report = `tick ${state.tick} pass ${state.pass} score ${state.score} streak ${state.streak} | ${sorted.length} frames mean ${mean.toFixed(2)} ms p95 ${percentile(sorted, 0.95).toFixed(2)} ms max ${percentile(sorted, 1).toFixed(2)} ms${amortised}`;
  window.__status = "done";
}

main().catch((error: unknown) => {
  window.__status = `error: ${error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error)}`;
});
