import { describe, expect, test } from "bun:test";
import { fakeContext, fakeFactory } from "./fake-canvas";
import * as props from "../src/props";
import {
  CABINET_DEFAULT,
  createCabinetScene,
  createDuctScene,
  createOpenSpaceScene,
  createRelayScene,
  createStrip,
  drawAirVent,
  drawPartition,
  drawPartitionShadow,
  drawRelayZone,
  itemsInRange,
  paintStatic,
} from "../src/scenes";
import { panelKind } from "../src/scenes/duct-wall";
import { drawEndCard, drawFloatingText, drawHudBand, drawProgress, drawScore, drawStartCard, drawStatPill, drawStreakBadge, type HudIcon } from "../src/hud";
import { FONT_FILES, fontUrl } from "../src/fonts";

describe("props", () => {
  test("every prop draws", () => {
    const f = fakeContext();
    const at = { x: 10, y: 20, scale: 0.5, angle: 0.1 };
    props.drawBill(f.ctx, { ...at, flip: 0.3 });
    props.drawCoin(f.ctx, { ...at, spin: 0.1 });
    for (const mark of ["check", "chart", "gm", "lines", "heart", "blank"] as const) props.drawStickyNote(f.ctx, { ...at, mark, color: "coral" });
    props.drawPaperPlane(f.ctx, { ...at, trail: 100 });
    props.drawFolder(f.ctx, at);
    props.drawMug(f.ctx, { ...at, steam: 1 });
    props.drawPaperBall(f.ctx, at);
    props.drawDustBunny(f.ctx, at);
    props.drawBadge(f.ctx, { ...at, name: "CEO" });
    props.drawPlant(f.ctx, at);
    for (const content of ["chart", "code", "logo", "off"] as const) props.drawMonitor(f.ctx, { ...at, content, t: 0.2 });
    props.drawForecastBoard(f.ctx, at);
    props.drawArrowSign(f.ctx, { ...at, dir: -1 });
    props.drawIdeaBox(f.ctx, { ...at, planted: 0.2, wobble: 0.5 });
    props.drawFilingCabinet(f.ctx, { ...at, open: 1 });
    props.drawClock(f.ctx, { ...at, hours: 3.5 });
    props.drawFan(f.ctx, { ...at, spin: 1, blur: 0.6 });
    expect(f.count("fill")).toBeGreaterThan(300);
  });

  test("the idea box slot scales with the box", () => {
    const a = props.ideaBoxSlot({ x: 0, y: 0 });
    const b = props.ideaBoxSlot({ x: 0, y: 0, scale: 0.5 });
    expect(b.w).toBeCloseTo(a.w / 2);
    expect(a.y).toBeLessThan(0);
  });
});

describe("layer caches", () => {
  test("a strip paints each segment once and keeps a bounded cache", () => {
    const { factory, made } = fakeFactory();
    let painted = 0;
    const strip = createStrip({ pixelRatio: 1, factory, y: 0, height: 100, segment: 500, keep: 3, paint: () => painted++ });
    const f = fakeContext();
    strip.draw(f.ctx, 0, 1080);
    const first = painted;
    strip.draw(f.ctx, 0, 1080);
    expect(painted).toBe(first);
    for (let x = 0; x < 20000; x += 300) strip.draw(f.ctx, x, 1080);
    expect(strip.size()).toBeLessThanOrEqual(Math.ceil(1080 / 500) + 2);
    expect(made()).toBe(painted);
  });

  test("a sliced strip prepares the segments ahead one slice per draw, each part once", () => {
    const { factory, made } = fakeFactory();
    const ranges: (readonly [number, number])[] = [];
    const strip = createStrip({ pixelRatio: 1, factory, y: 0, height: 100, segment: 500, keep: 3, slices: 4, paint: (_c, x0, x1) => ranges.push([x0, x1]) });
    const f = fakeContext();
    // The three visible segments at once, then one slice of the two segments ahead per draw.
    const visible = 3;
    for (let i = 1; i <= 8; i++) {
      strip.draw(f.ctx, 0, 1080);
      expect(ranges.length).toBe(visible + i);
    }
    strip.draw(f.ctx, 0, 1080);
    expect(ranges.length).toBe(visible + 8);
    expect(ranges.slice(0, visible)).toEqual([[0, 500], [500, 1000], [1000, 1500]]);
    // Each segment ahead is covered by four slices that meet end to end, none painted twice.
    for (const start of [1500, 2000]) {
      const slices = ranges.slice(visible).filter(([x0]) => x0 >= start && x0 < start + 500);
      expect(slices.length).toBe(4);
      expect(slices[0]![0]).toBe(start);
      for (let i = 1; i < slices.length; i++) expect(slices[i]![0]).toBe(slices[i - 1]![1]);
      expect(slices.at(-1)![1]).toBeGreaterThanOrEqual(start + 500);
    }
    for (let x = 0; x < 20000; x += 300) strip.draw(f.ctx, x, 1080);
    expect(strip.size()).toBeLessThanOrEqual(Math.ceil(1080 / 500) + 1 + 2);
    expect(made()).toBeLessThanOrEqual(Math.ceil(20300 / 500) + 3);
  });

  test("a static layer paints once", () => {
    const { factory, made } = fakeFactory();
    paintStatic({ pixelRatio: 2, factory }, 0, 0, 100, 100, () => undefined);
    expect(made()).toBe(1);
    expect(itemsInRange(0, 1000, 300, 0)).toEqual([0, 1, 2, 3]);
  });

  test("the duct wall never shows the same panel kind twice in a row", () => {
    for (let i = -200; i < 200; i++) expect(panelKind(i)).not.toBe(panelKind(i - 1));
  });
});

describe("scenes", () => {
  test("the four scenes draw with cached layers", () => {
    const { factory } = fakeFactory();
    const f = fakeContext();
    const o = { pixelRatio: 1, factory };
    const duct = createDuctScene(o);
    const relay = createRelayScene(o);
    const office = createOpenSpaceScene(o);
    const cabinet = createCabinetScene(o);
    for (const scroll of [0, 777, 5000]) {
      duct.drawBack(f.ctx, scroll, 1);
      duct.drawFront(f.ctx, scroll);
      relay.drawBack(f.ctx, scroll, 1);
      relay.drawFront(f.ctx, scroll);
    }
    office.drawBack(f.ctx, -2, 0.5);
    cabinet.drawBack(f.ctx);
    expect(cabinet.layout).toEqual(CABINET_DEFAULT);
    drawPartition(f.ctx, { x: 100, w: 150, gapTop: 600, gapBottom: 1100, index: 3 });
    drawPartitionShadow(f.ctx, { x: 700, w: 150, gapTop: 300, gapBottom: 900, index: 4 });
    drawRelayZone(f.ctx, { x0: 100, x1: 300, lineX: 200, label: "WIDE" });
    drawAirVent(f.ctx, 540, 300, 3, 0.2);
    expect(f.count("drawImage")).toBeGreaterThan(10);
  });
});

describe("hud", () => {
  test("every HUD element draws", () => {
    const f = fakeContext();
    for (const icon of ["timer", "walls", "baton", "target", "rows", "coin"] as HudIcon[]) drawStatPill(f.ctx, { x: 0, y: 0, icon, text: "8/48", frac: 0.1, alert: true });
    drawScore(f.ctx, { x: 540, y: 150, value: 120, pop: 0.5 });
    drawProgress(f.ctx, { x: 100, y: 100, w: 600, value: 3, total: 48, left: "A", right: "B" });
    drawHudBand(f.ctx, 0, 190);
    drawStreakBadge(f.ctx, { x: 0, y: 0, count: 5, t: 1 });
    for (const gesture of ["tap", "swipe-up", "swipe-side", "drag"] as const) drawStartCard(f.ctx, { width: 1080, height: 1920, title: "Stack Ranking", gesture, lines: ["Swipe to move.", "Tap to turn."], t: 0.7 });
    drawEndCard(f.ctx, { width: 1080, height: 1920, title: "Done", score: 100, best: 120, stats: [["A", "1"]], badge: "NEW BEST", t: 1 });
    expect(f.count("fillText")).toBeGreaterThan(20);
  });

  test("floating text pops then disappears after its life", () => {
    const alive = fakeContext();
    drawFloatingText(alive.ctx, { x: 0, y: 0, text: "+15", sub: "CENTERED", age: 0.1, burst: true, tone: "mint" });
    expect(alive.count("fillText")).toBeGreaterThan(0);
    const gone = fakeContext();
    drawFloatingText(gone.ctx, { x: 0, y: 0, text: "+15", age: 5 });
    expect(gone.ink()).toBe(0);
  });
});

describe("fonts", () => {
  test("font files and URLs", () => {
    expect(FONT_FILES.map((f) => f.family)).toEqual(["Manrope", "Manrope", "DM Sans", "DM Sans"]);
    expect(fontUrl("./fonts", "a.woff2")).toBe("./fonts/a.woff2");
    expect(fontUrl("./fonts/", "a.woff2")).toBe("./fonts/a.woff2");
  });
});
