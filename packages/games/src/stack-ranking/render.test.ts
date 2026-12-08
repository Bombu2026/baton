import { describe, expect, test } from "bun:test";
import { referenceBot } from "./bot";
import { createStackRenderer, filedLabel, formatClock } from "./render";
import { EMPTY_BOARD, ROWS } from "./rules-board";
import { DURATION_TICKS, stackRankingGame as game, type StackState } from "./rules";
import { boardFrom, deepFreeze, fakeContext, playEvents, seedOf } from "./test-helpers";

const seed = seedOf("render");
const draw = (state: StackState) => {
  const fake = fakeContext();
  createStackRenderer().draw(fake.ctx, deepFreeze(state), state.tick);
  return fake;
};

function midGame(): StackState {
  const run = referenceBot(seed);
  const cut = run.events.filter((e) => e.tick < 2000);
  let s = game.init(seed);
  let i = 0;
  while (s.tick < 2000) {
    const now = i < cut.length && cut[i]!.tick === s.tick ? [cut[i++]!] : [];
    s = game.step(s, now);
  }
  return s;
}

describe("labels", () => {
  test("names each filing", () => {
    expect([1, 2, 3, 4].map(filedLabel)).toEqual(["FILED", "DOUBLE FILED", "TRIPLE FILED", "QUADRUPLE FILED"]);
    expect(filedLabel(0)).toBe("");
  });

  test("shows the time left as minutes and seconds", () => {
    expect(formatClock(0)).toBe("1:30");
    expect(formatClock(1)).toBe("1:30");
    expect(formatClock(60)).toBe("1:29");
    expect(formatClock(DURATION_TICKS - 600)).toBe("0:10");
    expect(formatClock(DURATION_TICKS)).toBe("0:00");
    expect(formatClock(DURATION_TICKS + 30)).toBe("0:00");
  });
});

describe("renderer", () => {
  test("draws the opening state with score, clock and next piece", () => {
    const { calls, texts } = draw(game.init(seed));
    expect(calls.length).toBeGreaterThan(50);
    expect(texts).toContain("0");
    expect(texts).toContain("1:30");
    expect(texts).toContain("NEXT");
    expect(texts).toContain("SCORE");
  });

  test("draws a game in progress", () => {
    const s = midGame();
    expect(s.pieces).toBeGreaterThan(10);
    const { calls, texts } = draw(s);
    expect(texts).toContain(s.score.toLocaleString("en-US"));
    expect(calls.filter((c) => c === "fill" || c === "fillRect").length).toBeGreaterThan(20);
  });

  test("stamps a fresh filing and lets it fade", () => {
    const base = { ...game.init(seed), tick: 500, lastClearCount: 2, lastClearMask: (1 << (ROWS - 1)) | (1 << (ROWS - 2)) };
    expect(draw({ ...base, lastClearTick: 495 }).texts).toContain("DOUBLE FILED");
    expect(draw({ ...base, lastClearTick: 495 }).texts).toContain("+300");
    expect(draw({ ...base, lastClearTick: 300 }).texts).not.toContain("DOUBLE FILED");
    expect(draw({ ...base, lastClearCount: 4, lastClearTick: 499 }).texts).toContain("QUADRUPLE FILED");
  });

  test("draws an overflowed cabinet and the end of the clock", () => {
    const full = { ...game.init(seed), board: boardFrom(Array.from({ length: ROWS }, () => "###.####")), piece: null, over: true };
    expect(draw(full).texts).toContain("CABINET FULL");
    const timeUp = playEvents(seed, referenceBot(seed).events).state;
    expect(timeUp.tick).toBe(DURATION_TICKS);
    expect(draw(timeUp).texts).toContain("QUARTER CLOSED");
    expect(draw(timeUp).texts).toContain("0:00");
  });

  test("draws every piece kind in every rotation, including grips", () => {
    for (let kind = 0; kind < 7; kind++) {
      for (let rot = 0; rot < 4; rot++) {
        const s = { ...game.init(seed), board: EMPTY_BOARD, piece: { kind, rot, x: 2, y: 4 }, queue: [kind] };
        expect(draw(s).calls.length).toBeGreaterThan(50);
      }
    }
  });
});
