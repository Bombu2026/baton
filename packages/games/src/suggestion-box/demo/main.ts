// Bench: plays a scripted shift and freezes the frame chosen by the URL.
// ?script=mixed|perfect &at=ready|aim|flight|clean|rim|miss|floor|double|move|timeout|end &dt=<ticks>
// &dpr=2. Every tick up to the target is drawn at 60 fps display time, so effects have their
// real age. window.__status turns "done" when the frame is ready; window.__report holds costs.

import type { RenderFrame } from "@baton/engine";
import { loadArtFonts } from "@baton/art";
import { createAimChannel } from "../aim";
import { createRenderer } from "../render";
import { OUTCOME_CLEAN, OUTCOME_MISS, OUTCOME_RIM, OUTCOME_TIMEOUT } from "../rules-physics";
import { PHASE_AIM, PHASE_FLIGHT, PHASE_OVER, PHASE_RESULT, type SuggestionState } from "../rules";
import { floorTickOf } from "../view";
import { MIXED, PERFECT, playScript, type Timeline } from "./plan";

declare global {
  interface Window {
    __status?: string;
    __report?: string;
  }
}

const FRAME_MS = 1000 / 60;

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const firstIndex = (states: readonly SuggestionState[], test: (s: SuggestionState, prev: SuggestionState) => boolean): number => {
  for (let i = 1; i < states.length; i++) if (test(states[i]!, states[i - 1]!)) return i;
  return -1;
};

const entered = (phase: number, outcome?: number) => (s: SuggestionState, p: SuggestionState): boolean =>
  s.phase === phase && p.phase !== phase && (outcome === undefined || s.shot.outcome === outcome);

/** Index in the timeline of the requested moment, and extra outro time for the end card. */
function target(tl: Timeline, at: string, dt: number): { readonly index: number; readonly outroMs: number } {
  const s = tl.states;
  const last = s.length - 1;
  const pick = (i: number): { index: number; outroMs: number } => ({ index: Math.max(0, Math.min(last, i + dt)), outroMs: 0 });
  switch (at) {
    case "ready":
      return pick(22);
    case "aim":
      return pick(firstIndex(s, entered(PHASE_FLIGHT)) - 4);
    case "flight":
      return pick(firstIndex(s, entered(PHASE_FLIGHT)) + 22);
    case "clean":
      return pick(firstIndex(s, entered(PHASE_RESULT, OUTCOME_CLEAN)) + 4);
    case "rim":
      return pick(firstIndex(s, entered(PHASE_RESULT, OUTCOME_RIM)) + 2);
    case "miss":
      return pick(firstIndex(s, entered(PHASE_RESULT, OUTCOME_MISS)) + 6);
    case "floor": {
      const launch = firstIndex(s, (x, p) => x.phase === PHASE_FLIGHT && p.phase !== PHASE_FLIGHT && x.shot.outcome === OUTCOME_MISS);
      return pick(launch + (floorTickOf(s[launch]!) ?? 0) + 2);
    }
    case "double":
      return pick(firstIndex(s, (x, p) => entered(PHASE_RESULT, OUTCOME_CLEAN)(x, p) && x.tally.streak === 4) + 8);
    case "move":
      return pick(firstIndex(s, (x, p) => x.throwIndex === 3 && p.throwIndex === 2) + 9);
    case "timeout":
      return pick(firstIndex(s, entered(PHASE_RESULT, OUTCOME_TIMEOUT)) + 12);
    case "end":
      return { index: firstIndex(s, entered(PHASE_OVER)), outroMs: 2600 + dt * FRAME_MS };
    default: {
      const throwNo = /^throw(\d+)$/.exec(at);
      if (throwNo !== null) return pick(firstIndex(s, (x) => x.throwIndex === Number(throwNo[1]) && x.phase === PHASE_AIM) + 22);
      return pick(Number(at) || 0);
    }
  }
}

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const script = params.get("script") === "perfect" ? PERFECT : MIXED;
  const at = params.get("at") ?? "ready";
  const dt = Number(params.get("dt") ?? "0");
  const dpr = Number(params.get("dpr") ?? "2");
  const raster = params.get("raster") === "1";
  const bare = params.get("bare") === "1";
  await loadArtFonts("../../../../../apps/site/public/fonts/");
  const canvas = document.querySelector("canvas");
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) {
    window.__status = "no canvas";
    return;
  }
  canvas.width = 360 * dpr;
  canvas.height = 640 * dpr;
  const tl = playScript(params.get("seed") ?? "one", script);
  const goal = target(tl, at, dt);
  if (goal.index < 0) {
    window.__status = `moment "${at}" not in this script`;
    return;
  }
  const channel = createAimChannel();
  const renderer = createRenderer(channel, { sound: null, haptics: null, random: seeded(7), reducedMotion: false });
  const costs: number[] = [];
  const paint = (frame: RenderFrame<SuggestionState>): void => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, 360, 640);
    const t0 = performance.now();
    if (bare) ctx.fillRect(0, 0, 360, 640);
    else renderer.drawFrame?.(ctx, frame);
    if (raster) ctx.getImageData(0, 0, 1, 1);
    costs.push(performance.now() - t0);
  };
  let before = tl.states[0]!;
  for (let i = 0; i <= goal.index; i++) {
    const state = tl.states[i]!;
    channel.write(tl.aims[i] ?? null);
    paint({ state, previous: tl.states[Math.max(0, i - 1)]!, before, steps: i === 0 ? [] : [state], inputs: [], tick: state.tick, alpha: 0, timeMs: i * FRAME_MS, dtMs: FRAME_MS, finished: false, finishedForMs: 0 });
    before = state;
  }
  const final = tl.states[goal.index]!;
  for (let ms = FRAME_MS; ms <= goal.outroMs; ms += FRAME_MS) {
    paint({ state: final, previous: final, before: final, steps: [], inputs: [], tick: final.tick, alpha: 1, timeMs: 0, dtMs: FRAME_MS, finished: true, finishedForMs: ms });
  }
  const sorted = [...costs].sort((a, b) => a - b);
  const mean = costs.reduce((a, b) => a + b, 0) / costs.length;
  window.__report = `tick ${final.tick}, ${costs.length} frames, mean ${mean.toFixed(2)} ms, p95 ${(sorted[Math.floor(sorted.length * 0.95)] ?? 0).toFixed(2)} ms, max ${(sorted[sorted.length - 1] ?? 0).toFixed(2)} ms`;
  window.__status = "done";
}

main().catch((e: unknown) => {
  window.__status = `error: ${e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e)}`;
});
