import { describe, expect, test } from "bun:test";
import { runGame, type RunResult } from "../src/host/run-game";
import { simulate } from "../src/core/simulate";
import { parsePubkey } from "../src/core/pubkey";
import { APP_SALT_DEV, daySeed, playerSeed } from "../src/core/seeds";
import { toyGame, type ToyState } from "../src/testing/toy-game";
import { toyModule } from "../src/testing/toy-module";
import { testPlayer } from "../src/testing/players";
import type { GameModule, RenderFrame } from "../src/host/types";
import { createJuice } from "../src/host/juice/juice";
import { fakeCanvas, ManualClock } from "./fakes";
import { unwrap } from "./helpers";

const FRAME_MS = 1000 / 60;
const SEED = playerSeed(daySeed(20_794, APP_SALT_DEV), unwrap(parsePubkey(testPlayer(5))));

interface Seen {
  readonly tick: number;
  readonly alpha: number;
  readonly timeMs: number;
  readonly dtMs: number;
  readonly previousTick: number;
  readonly beforeTick: number;
  readonly stepTicks: readonly number[];
  readonly inputs: number;
  readonly finished: boolean;
  readonly finishedForMs: number;
}

function recording(outroMs?: number): { module: GameModule<ToyState>; frames: Seen[]; draws: () => number } {
  const frames: Seen[] = [];
  let draws = 0;
  const module: GameModule<ToyState> = {
    ...toyModule,
    createRenderer: () => ({
      draw: () => {
        draws++;
      },
      drawFrame: (_ctx, f: RenderFrame<ToyState>) => {
        frames.push({
          tick: f.tick,
          alpha: f.alpha,
          timeMs: f.timeMs,
          dtMs: f.dtMs,
          previousTick: f.previous.tick,
          beforeTick: f.before.tick,
          stepTicks: f.steps.map((s) => s.tick),
          inputs: f.inputs.length,
          finished: f.finished,
          finishedForMs: f.finishedForMs,
        });
      },
      ...(outroMs === undefined ? {} : { outroMs }),
    }),
  };
  return { module, frames, draws: () => draws };
}

describe("runGame display frames", () => {
  test("passes display time, the tick fraction and the previous state", () => {
    const { module, frames, draws } = recording();
    const clock = new ManualClock();
    void runGame(module, fakeCanvas(360, 640).element, SEED, { clock });
    expect(frames[0]).toMatchObject({ tick: 0, alpha: 0, timeMs: 0, dtMs: 0, stepTicks: [], finished: false });
    clock.advance(FRAME_MS / 2);
    expect(frames[1]!.stepTicks).toEqual([]);
    expect(frames[1]!.alpha).toBeCloseTo(0.5, 6);
    expect(frames[1]!.timeMs).toBeCloseTo(FRAME_MS / 2, 6);
    clock.advance(FRAME_MS);
    expect(frames[2]).toMatchObject({ tick: 1, previousTick: 0, beforeTick: 0, stepTicks: [1] });
    expect(frames[2]!.alpha).toBeCloseTo(0.5, 6);
    expect(frames[2]!.dtMs).toBeCloseTo(FRAME_MS, 6);
    expect(draws()).toBe(0);
  });

  test("lists every tick of a long frame and clamps the frame time", () => {
    const { module, frames } = recording();
    const clock = new ManualClock();
    void runGame(module, fakeCanvas(360, 640).element, SEED, { clock });
    clock.advance(5 * FRAME_MS + 1);
    expect(frames[1]).toMatchObject({ tick: 5, previousTick: 4, beforeTick: 0, stepTicks: [1, 2, 3, 4, 5] });
    clock.advance(10_000);
    expect(frames[2]!.dtMs).toBeLessThanOrEqual(250);
    expect(frames[2]!.alpha).toBeGreaterThanOrEqual(0);
    expect(frames[2]!.alpha).toBeLessThan(1);
  });

  test("reports each accepted input once", () => {
    const { module, frames } = recording();
    const clock = new ManualClock();
    const canvas = fakeCanvas(360, 640);
    void runGame(module, canvas.element, SEED, { clock });
    canvas.tap(100, 100);
    clock.advance(FRAME_MS);
    clock.advance(FRAME_MS);
    expect(frames.map((f) => f.inputs)).toEqual([0, 1, 0]);
  });

  test("keeps painting during the outro without ticking, then resolves with the same result", async () => {
    const plain = await runGame(toyModule, fakeCanvas(360, 640).element, SEED, { clock: drive(new ManualClock()) });
    const { module, frames } = recording(500);
    const clock = new ManualClock();
    const canvas = fakeCanvas(360, 640);
    const box = { settled: null as RunResult | null };
    const promise = runGame(module, canvas.element, SEED, { clock }).then((r) => (box.settled = r));
    while (frames.at(-1)?.finished !== true) clock.advance(1000);
    expect(canvas.listeners.get("pointerdown")?.size).toBe(0);
    canvas.tap(10, 10);
    clock.advance(200);
    await Promise.resolve();
    expect(box.settled).toBeNull();
    expect(frames.at(-1)).toMatchObject({ tick: 600, finished: true, stepTicks: [], alpha: 1 });
    expect(frames.at(-1)!.finishedForMs).toBeCloseTo(200, 6);
    clock.advance(400);
    await promise;
    expect(box.settled).toEqual(plain);
    expect(clock.pending).toBeNull();
  });

  test("an abort during the outro resolves with the finished result", async () => {
    const { module, frames } = recording(5000);
    const clock = new ManualClock();
    const controller = new AbortController();
    const promise = runGame(module, fakeCanvas(360, 640).element, SEED, { clock, signal: controller.signal });
    while (frames.at(-1)?.finished !== true) clock.advance(1000);
    controller.abort(new Error("left"));
    const result = await promise;
    expect(result.ticks).toBe(600);
    expect(clock.pending).toBeNull();
  });

  test("an invalid outro length ends the run at once", async () => {
    const { module } = recording(Number.NaN);
    const clock = new ManualClock();
    const result = await runGame(module, fakeCanvas(360, 640).element, SEED, { clock: drive(clock) });
    expect(result.ticks).toBe(600);
  });

  test("a juiced renderer with display randomness leaves the replay exact", async () => {
    const module: GameModule<ToyState> = {
      ...toyModule,
      createRenderer: () => {
        const base = toyModule.createRenderer();
        const juice = createJuice<ToyState>({
          detect: (a, b) => (b.hits > a.hits ? [{ type: "score", tier: "perfect", value: 1, x: a.targetX, y: a.targetY }] : []),
          sound: null,
          haptics: null,
        });
        return {
          draw: base.draw,
          drawFrame: (ctx, f) => {
            juice.update(f);
            juice.render(ctx, () => base.draw(ctx, f.state, f.tick));
          },
        };
      },
    };
    const canvas = fakeCanvas(180, 320);
    const clock = new ManualClock();
    const seen = { latest: null as ToyState | null };
    const promise = runGame(module, canvas.element, SEED, {
      clock,
      onFrame: (s) => {
        seen.latest = s;
      },
    });
    let frame = 0;
    while (clock.pending !== null) {
      const s = seen.latest;
      if (s !== null && frame % 7 === 0) canvas.tap(s.targetX / 2, s.targetY / 2);
      clock.advance(FRAME_MS * (0.5 + (frame % 3) * 0.75));
      frame++;
    }
    const result = await promise;
    expect(result.score).toBeGreaterThan(5);
    const replayed = unwrap(simulate(toyGame, SEED, result.events, result.ticks));
    expect(replayed.stateHash).toBe(result.stateHash);
    expect(replayed.score).toBe(result.score);
    expect(canvas.calls).toContain("arc");
  });
});

function drive(clock: ManualClock): ManualClock {
  const request = clock.request.bind(clock);
  clock.request = (callback) => {
    const handle = request(callback);
    queueMicrotask(() => clock.advance(1000));
    return handle;
  };
  return clock;
}
