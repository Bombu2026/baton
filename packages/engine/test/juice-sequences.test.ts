import { describe, expect, test } from "bun:test";
import {
  bannerPose,
  COUNTDOWN_STEP_MS,
  COUNTDOWN_TOTAL_MS,
  countdownAt,
  countdownCue,
  countUpValue,
  drawBanner,
  drawCountdown,
  drawEndScreen,
  drawTransition,
  transitionCover,
} from "../src/host/juice/sequences";
import { BATON_PALETTE } from "../src/host/juice/palette";
import { fakeContext } from "./juice-fakes";

const STYLE = { palette: BATON_PALETTE, font: "sans-serif", width: 360, height: 640, reducedMotion: false };

describe("countdown", () => {
  test("reads 3, 2, 1, GO, then ends", () => {
    expect(COUNTDOWN_STEP_MS).toBe(800);
    expect(COUNTDOWN_TOTAL_MS).toBe(3000);
    const at = (ms: number): string => countdownAt(ms).label;
    expect([at(-50), at(0), at(799), at(800), at(1600), at(2400), at(2999)]).toEqual(["3", "3", "3", "2", "1", "GO", "GO"]);
    expect(countdownAt(2999).done).toBe(false);
    expect(countdownAt(3000).done).toBe(true);
    expect(countdownAt(400).t).toBeCloseTo(0.5, 9);
  });

  test("cues each step once, even when a frame skips ahead", () => {
    expect(countdownCue(-1, 0)).toBe(0);
    expect(countdownCue(0, 500)).toBe(-1);
    expect(countdownCue(700, 900)).toBe(1);
    expect(countdownCue(2300, 2500)).toBe(3);
    expect(countdownCue(0, 2500)).toBe(3);
    expect(countdownCue(2900, 3100)).toBe(-1);
    expect(countdownCue(900, 900)).toBe(-1);
  });

  test("draws the current label and nothing once done", () => {
    const fake = fakeContext();
    drawCountdown(fake.ctx, 900, STYLE);
    expect(fake.texts()).toContain("2");
    expect(fake.depth()).toBe(0);
    const done = fakeContext();
    drawCountdown(done.ctx, 3200, STYLE);
    expect(done.calls.length).toBe(0);
  });
});

describe("streak banner", () => {
  test("slides in, holds, slides out", () => {
    const start = bannerPose(0, 700);
    const held = bannerPose(400, 700);
    const leaving = bannerPose(1000, 700);
    const gone = bannerPose(2000, 700);
    expect(start.x).toBeLessThan(-0.5);
    expect(held.x).toBeCloseTo(0, 9);
    expect(held.alpha).toBe(1);
    expect(leaving.x).toBeGreaterThan(0);
    expect(gone.done).toBe(true);
  });

  test("draws its text while visible", () => {
    const fake = fakeContext();
    drawBanner(fake.ctx, "COMBO x5", "#5aea98", 300, 700, STYLE);
    expect(fake.texts()).toEqual(["COMBO x5"]);
    expect(fake.depth()).toBe(0);
    const gone = fakeContext();
    drawBanner(gone.ctx, "COMBO x5", "#5aea98", 5000, 700, STYLE);
    expect(gone.calls.length).toBe(0);
  });
});

describe("transitions", () => {
  test("an entry uncovers the screen, an exit covers it", () => {
    expect(transitionCover("in", 0)).toBe(1);
    expect(transitionCover("in", 1)).toBe(0);
    expect(transitionCover("out", 0)).toBe(0);
    expect(transitionCover("out", 1)).toBe(1);
    expect(transitionCover("in", 0.5)).toBeGreaterThan(0);
    expect(transitionCover("in", 0.5)).toBeLessThan(1);
  });

  test("draws an iris only while partly covered", () => {
    const half = fakeContext();
    drawTransition(half.ctx, 0.5, STYLE);
    expect(half.names()).toContain("arc");
    const full = fakeContext();
    drawTransition(full.ctx, 1, STYLE);
    expect(full.count("fillRect")).toBe(1);
    const none = fakeContext();
    drawTransition(none.ctx, 0, STYLE);
    expect(none.calls.length).toBe(0);
  });
});

describe("end screen", () => {
  test("the score counts up in whole numbers and lands exactly on the target", () => {
    expect(countUpValue(1234, 0, 1000)).toBe(0);
    expect(countUpValue(1234, 1000, 1000)).toBe(1234);
    expect(countUpValue(1234, 5000, 1000)).toBe(1234);
    expect(countUpValue(1234, 100, 0)).toBe(1234);
    expect(countUpValue(0, 500, 1000)).toBe(0);
    let last = -1;
    for (let ms = 0; ms <= 1000; ms += 10) {
      const value = countUpValue(1234, ms, 1000);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(last);
      last = value;
    }
  });

  test("draws the title and the counted score", () => {
    const fake = fakeContext();
    drawEndScreen(fake.ctx, { title: "TIME UP", score: 1200, subtitle: "12 passes" }, 5000, STYLE);
    expect(fake.texts()).toEqual(expect.arrayContaining(["TIME UP", "1200", "12 passes"]));
    expect(fake.depth()).toBe(0);
  });
});
