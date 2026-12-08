import { describe, expect, test } from "bun:test";
import type { InputEvent, RenderFrame } from "@baton/engine";
import { referenceBot } from "./bot";
import { createStackRenderer } from "./render";
import { DOWN, ROD_SLEEVE, ROD_WHITE, UP } from "./render-baton";
import { boardRods, findLocked, inferMaterials, lockMaterials, matchesBoard, pieceRods } from "./render-pieces";
import { StackView, type ViewEvent } from "./render-track";
import { COLS, EMPTY_BOARD, ROWS } from "./rules-board";
import { SHAFT_4, TONFA_LONG, TONFA_SHORT } from "./rules-pieces";
import { CODE_DROP, stackRankingGame as game, type StackState } from "./rules";
import { boardFrom, fakeContext, seedOf } from "./test-helpers";

const TICK_MS = 1000 / 60;

function frame(before: StackState, state: StackState, inputs: readonly InputEvent[], timeMs: number): RenderFrame<StackState> {
  return { state, previous: before, before, steps: [state], inputs, tick: state.tick, alpha: 0, timeMs, dtMs: TICK_MS, finished: false, finishedForMs: 0 };
}

function playWithView(seed: Uint8Array, view: StackView): { events: ViewEvent[]; matched: boolean } {
  const bot = referenceBot(seed).events;
  const events: ViewEvent[] = [];
  let s = game.init(seed);
  let i = 0;
  let matched = true;
  while (!game.isOver(s) && s.tick < game.maxTicks) {
    const now: InputEvent[] = [];
    while (i < bot.length && bot[i]!.tick === s.tick) now.push(bot[i++]!);
    const next = game.step(s, now);
    events.push(...view.observe(frame(s, next, now, next.tick * TICK_MS)));
    if (view.pending === null && !matchesBoard(next.board, view.mats)) matched = false;
    s = next;
  }
  for (let t = 1; t <= 40; t++) events.push(...view.observe({ ...frame(s, s, [], (s.tick + t) * TICK_MS), steps: [] }));
  return { events, matched };
}

describe("lock detection", () => {
  test("finds the dropped piece where it came to rest", () => {
    const s = game.init(seedOf("lock"));
    const dropped = game.step(s, [{ tick: 0, code: CODE_DROP, x: 0, y: 0 }]);
    const locked = findLocked(s, dropped);
    expect(locked).not.toBeNull();
    expect(locked!.kind).toBe(s.piece!.kind);
    expect(locked!.x).toBe(s.piece!.x);
    expect(locked!.y).toBeGreaterThan(s.piece!.y);
  });

  test("ignores transitions that lock nothing", () => {
    const s = game.init(seedOf("lock"));
    expect(findLocked(s, game.step(s, []))).toBeNull();
  });
});

describe("baton materials", () => {
  test("a tonfa keeps its handle on the sleeve, next to the white", () => {
    const rods = pieceRods({ kind: TONFA_LONG, rot: 0, x: 0, y: 0 });
    const grip = rods.find((r) => r.row === 0)!;
    const under = rods.find((r) => r.row === 1 && r.col === grip.col)!;
    const beside = rods.find((r) => r.row === 1 && r.col === grip.col + 1)!;
    expect(under.mat).toBe(ROD_SLEEVE);
    expect(beside.mat).toBe(ROD_WHITE);
  });

  test("a standing baton cut by a filed row keeps its colours, its axis and its snapped end", () => {
    const piece = { kind: SHAFT_4, rot: 1, x: -2, y: ROWS - 4 };
    const rows = pieceRods(piece).sort((a, b) => a.row - b.row);
    const filled = boardFrom(["........", "........", ".#######", "........"]);
    const mats = lockMaterials(inferMaterials(filled), piece, 1 << (ROWS - 2));
    const board = boardFrom(["........", "#.......", "#.......", "#......."]);
    const linked = [...board];
    linked[(ROWS - 3) * COLS] = 1 | 16;
    linked[(ROWS - 2) * COLS] = 1 | 4;
    linked[(ROWS - 1) * COLS] = 1;
    const kept = boardRods(linked, mats).filter((r) => r.col === 0).sort((a, b) => a.row - b.row);
    expect(kept.map((r) => r.mat)).toEqual([rows[0]!.mat, rows[1]!.mat, rows[3]!.mat]);
    expect(kept.every((r) => r.vertical)).toBe(true);
    expect(kept[1]!.cut & DOWN).toBe(DOWN);
    expect(kept[2]!.cut & UP).toBe(UP);
  });

  test("an unknown board gets a material for every occupied cell", () => {
    const board = boardFrom(["##g.....", "###....."]);
    const mats = inferMaterials(board);
    expect(matchesBoard(board, mats)).toBe(true);
    expect(matchesBoard(EMPTY_BOARD, mats)).toBe(false);
  });

  test("a short tonfa's handle sits on its one sleeve cell", () => {
    const rods = pieceRods({ kind: TONFA_SHORT, rot: 0, x: 0, y: 0 });
    expect(rods.filter((r) => r.mat === ROD_SLEEVE).length).toBe(1);
  });
});

describe("view over a whole game", () => {
  const seed = seedOf("view");
  const view = new StackView();
  const run = playWithView(seed, view);
  const count = (type: ViewEvent["type"]): number => run.events.filter((e) => e.type === type).length;

  test("remembers a material for every filed cell, all game long", () => {
    expect(run.matched).toBe(true);
  });

  test("reports moves, turns, landings, filings, quarters, the last seconds and the end", () => {
    expect(count("move")).toBeGreaterThan(20);
    expect(count("turn")).toBeGreaterThan(5);
    expect(count("land")).toBeGreaterThan(30);
    expect(count("clear")).toBeGreaterThan(5);
    expect(count("quarter")).toBe(3);
    expect(count("second")).toBe(10);
    expect(count("end")).toBe(1);
  });
});

describe("renderer frames", () => {
  test("paints live frames from the first tick to the results card", () => {
    const seed = seedOf("frames");
    const bot = referenceBot(seed).events;
    const renderer = createStackRenderer({ sound: null, haptics: null, factory: null, random: () => 0.5 });
    let s = game.init(seed);
    let i = 0;
    let texts: string[] = [];
    while (!game.isOver(s) && s.tick < game.maxTicks) {
      const now: InputEvent[] = [];
      while (i < bot.length && bot[i]!.tick === s.tick) now.push(bot[i++]!);
      const next = game.step(s, now);
      const f = frame(s, next, now, next.tick * TICK_MS);
      if (next.tick % 450 === 0) {
        const fake = fakeContext();
        renderer.drawFrame!(fake.ctx, f);
        texts = fake.texts;
      } else renderer.observe(f);
      s = next;
    }
    expect(texts).toContain("SCORE");
    const fake = fakeContext();
    renderer.drawFrame!(fake.ctx, { ...frame(s, s, [], s.tick * TICK_MS + 4000), steps: [], finished: true, finishedForMs: 4000 });
    expect(fake.texts).toContain("QUARTER CLOSED");
    expect(fake.texts).toContain(s.score.toLocaleString("en-US"));
    expect(renderer.outroMs).toBeGreaterThan(3000);
  });
});
