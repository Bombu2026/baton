import { describe, expect, test } from "bun:test";
import { runGame, type RunResult } from "../src/host/run-game";
import { buildReplay } from "../src/host/build-replay";
import { simulate } from "../src/core/simulate";
import { verifyReplay } from "../src/core/verify";
import { createRegistry } from "../src/core/game";
import { parsePubkey } from "../src/core/pubkey";
import { APP_SALT_DEV, daySeed, playerSeed } from "../src/core/seeds";
import { toyGame, type ToyState } from "../src/testing/toy-game";
import { toyModule } from "../src/testing/toy-module";
import { testPlayer } from "../src/testing/players";
import { fakeCanvas, ManualClock } from "./fakes";
import { unwrap } from "./helpers";

const FRAME_MS = 1000 / 60;
const DAY = 20_794;
const PLAYER = testPlayer(5);
const SEED = playerSeed(daySeed(DAY, APP_SALT_DEV), unwrap(parsePubkey(PLAYER)));

async function playToEnd(tapEvery: number): Promise<{ result: RunResult; canvas: ReturnType<typeof fakeCanvas>; frames: number }> {
  const canvas = fakeCanvas(180, 320);
  const clock = new ManualClock();
  const seen = { latest: null as ToyState | null };
  const promise = runGame(toyModule, canvas.element, SEED, {
    clock,
    devicePixelRatio: () => 2,
    onFrame: (state) => {
      seen.latest = state;
    },
  });
  let frames = 0;
  while (clock.pending !== null) {
    const state = seen.latest;
    if (state !== null && frames % tapEvery === 0) canvas.tap(state.targetX / 2, state.targetY / 2);
    clock.advance(FRAME_MS + 0.001);
    frames++;
  }
  return { result: await promise, canvas, frames };
}

describe("runGame", () => {
  test("plays a full game whose record replays to the same hash", async () => {
    const { result, canvas } = await playToEnd(8);
    expect(result.ticks).toBe(600);
    expect(result.score).toBeGreaterThan(10);
    const replayed = unwrap(simulate(toyGame, SEED, result.events, result.ticks));
    expect(replayed.score).toBe(result.score);
    expect(replayed.stateHash).toBe(result.stateHash);
    expect([canvas.width(), canvas.height()]).toEqual([360, 640]);
    expect(canvas.calls).toContain("setTransform");
    expect(canvas.calls).toContain("fillRect");
    expect(canvas.listeners.get("pointerdown")?.size).toBe(0);
  });

  test("applies the minimal gap at the source", async () => {
    const { result } = await playToEnd(1);
    for (let i = 1; i < result.events.length; i++) {
      expect(result.events[i]!.tick - result.events[i - 1]!.tick).toBeGreaterThanOrEqual(toyGame.minEventGapTicks);
    }
    expect(result.events.length).toBeLessThanOrEqual(toyGame.maxEvents);
  });

  test("builds a replay that the verifier accepts", async () => {
    const { result } = await playToEnd(7);
    const replay = buildReplay(toyModule, DAY, PLAYER, result);
    expect(replay.engine).toBe("toy-taps@1");
    const verdict = verifyReplay(replay, createRegistry([toyGame]), { appSalt: APP_SALT_DEV });
    expect(verdict).toEqual({ ok: true, score: result.score, stateHash: result.stateHash, ticks: 600 });
  });

  test("runs at most five steps on a long frame", async () => {
    const canvas = fakeCanvas(360, 640);
    const clock = new ManualClock();
    const ticks: number[] = [];
    const promise = runGame(toyModule, canvas.element, SEED, { clock, onFrame: (_s, tick) => ticks.push(tick) });
    clock.advance(10_000);
    clock.advance(FRAME_MS + 0.001);
    expect(ticks).toEqual([5, 6]);
    expect(clock.pending).not.toBeNull();
    while (clock.pending !== null) clock.advance(10_000);
    expect((await promise).ticks).toBe(600);
  });

  test("stops cleanly when aborted", async () => {
    const canvas = fakeCanvas(360, 640);
    const clock = new ManualClock();
    const controller = new AbortController();
    const promise = runGame(toyModule, canvas.element, SEED, { clock, signal: controller.signal });
    clock.advance(FRAME_MS * 3);
    controller.abort(new Error("player left"));
    await expect(promise).rejects.toThrow("player left");
    expect(clock.pending).toBeNull();
    expect(clock.cancelled).toBe(1);
    expect(canvas.listeners.get("pointerdown")?.size).toBe(0);
  });

  test("refuses to start with an aborted signal or without a 2d context", async () => {
    const controller = new AbortController();
    controller.abort(new Error("too late"));
    const clock = new ManualClock();
    await expect(runGame(toyModule, fakeCanvas(360, 640).element, SEED, { clock, signal: controller.signal })).rejects.toThrow("too late");
    expect(clock.pending).toBeNull();
    await expect(runGame(toyModule, fakeCanvas(360, 640, false).element, SEED, { clock })).rejects.toThrow("2d");
  });

  test("falls back to requestAnimationFrame and performance.now", async () => {
    const cancelled: number[] = [];
    let frames = 0;
    const stubs: Record<string, unknown> = {
      requestAnimationFrame: (callback: (time: number) => void) => {
        frames++;
        return Number(setTimeout(() => callback(performance.now() + frames * FRAME_MS), 0));
      },
      cancelAnimationFrame: (handle: number) => {
        clearTimeout(handle);
        cancelled.push(handle);
      },
    };
    for (const [name, value] of Object.entries(stubs)) {
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }
    const controller = new AbortController();
    const promise = runGame(toyModule, fakeCanvas(360, 640).element, SEED, { signal: controller.signal });
    while (frames < 4) await new Promise((resolve) => setTimeout(resolve, 1));
    controller.abort(new Error("stop"));
    await expect(promise).rejects.toThrow("stop");
    expect(cancelled.length).toBe(1);
    for (const name of Object.keys(stubs)) Reflect.deleteProperty(globalThis, name);
  });
});
