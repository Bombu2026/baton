import { describe, expect, test } from "bun:test";
import { fakeContext } from "./fake-canvas";
import {
  BATON_PIECES,
  assignBatonMaterials,
  batonGeometry,
  batonPoint,
  drawBaton,
  drawBatonCells,
  drawBatonHandle,
  drawBatonHeld,
  drawBatonLying,
  drawBatonRotor,
  drawBatonShaft,
  drawBatonSpin,
  inferLinks,
  LINK,
  pieceCells,
  shaftMaterials,
} from "../src/baton";

describe("baton geometry follows the brand reference", () => {
  const g = batonGeometry(200);

  test("white upper 57 %, mint lower 43 %", () => {
    expect((g.junction - g.tip) / g.length).toBeCloseTo(0.57, 5);
    expect((g.butt - g.junction) / g.length).toBeCloseTo(0.43, 5);
  });

  test("the side handle leaves the sleeve just under the junction and is a quarter long", () => {
    expect(g.handleX).toBeGreaterThan(g.junction);
    expect(g.handleX - g.bossR).toBeGreaterThan(g.junction);
    expect((g.reach - g.r) / g.length).toBeCloseTo(0.25, 5);
    expect(g.ribs.length).toBe(5);
  });

  test("named points follow pivot, angle and flip", () => {
    const at = { x: 100, y: 50, length: 200, pivot: "center" as const };
    expect(batonPoint("center", at)).toEqual([100, 50]);
    const [kx, ky] = batonPoint("knob", at);
    expect(ky).toBeLessThan(50);
    expect(kx).toBeGreaterThan(100);
    const [, flipped] = batonPoint("knob", { ...at, flip: true });
    expect(flipped).toBeGreaterThan(50);
    const [tx, ty] = batonPoint("tip", { ...at, angle: Math.PI / 2 });
    expect(tx).toBeCloseTo(100);
    expect(ty).toBeCloseTo(-50);
  });
});

describe("grid pieces read as the baton", () => {
  test("straight shafts are white first, then mint", () => {
    expect(shaftMaterials(2, null)).toEqual(["white", "sleeve"]);
    expect(shaftMaterials(3, null)).toEqual(["white", "white", "sleeve"]);
    expect(shaftMaterials(4, null)).toEqual(["white", "white", "sleeve", "sleeve"]);
  });

  test("a tonfa's handle cell sits on the sleeve, next to the white", () => {
    const short = BATON_PIECES["tonfa-short"] ?? [];
    expect(assignBatonMaterials(short)).toEqual(["grip", "sleeve", "white", "white"]);
    const long = BATON_PIECES["tonfa-long"] ?? [];
    expect(assignBatonMaterials(long)).toEqual(["grip", "sleeve", "sleeve", "white", "white"]);
  });

  test("pieceCells turns keep every cell and its material", () => {
    for (const name of Object.keys(BATON_PIECES)) {
      const base = pieceCells(name, 0);
      for (let t = 1; t < 4; t++) {
        const turned = pieceCells(name, t);
        expect(turned.length).toBe(base.length);
        expect(turned.map((c) => c.material).sort()).toEqual(base.map((c) => c.material).sort());
      }
    }
  });

  test("links join shaft cells and the handle to its shaft cell", () => {
    const cells = pieceCells("tonfa-short", 0);
    const links = inferLinks(cells);
    const grip = cells.findIndex((c) => c.material === "grip");
    expect(links[grip]).toBe(LINK.down);
  });
});

describe("every baton view draws", () => {
  test("reference drawing, parts and views", () => {
    const f = fakeContext();
    drawBaton(f.ctx, { x: 0, y: 0, length: 300 });
    drawBaton(f.ctx, { x: 0, y: 0, length: 24 });
    drawBatonShaft(f.ctx, { x: 0, y: 0, length: 120, detail: "full" });
    drawBatonHandle(f.ctx, { x: 0, y: 0, length: 120, detail: "simple" });
    drawBatonSpin(f.ctx, { x: 0, y: 0, length: 150, spin: 20 });
    drawBatonRotor(f.ctx, { x: 0, y: 0, length: 200, spinAngle: 1, layer: "all", withHandle: true });
    drawBatonLying(f.ctx, { x: 0, y: 0, length: 150, facing: -1 });
    drawBatonHeld(f.ctx, { x: 0, y: 0, length: 150 });
    expect(f.count("fill")).toBeGreaterThan(80);
  });

  test("small batons switch to the simplified drawing", () => {
    const big = fakeContext();
    drawBaton(big.ctx, { x: 0, y: 0, length: 300 });
    const small = fakeContext();
    drawBaton(small.ctx, { x: 0, y: 0, length: 24 });
    expect(small.ink()).toBeLessThan(big.ink());
    expect(small.ink()).toBeGreaterThan(5);
  });

  test("cells draw solid, ghost and flashing", () => {
    const f = fakeContext();
    for (const name of Object.keys(BATON_PIECES)) drawBatonCells(f.ctx, pieceCells(name, 1), { x: 0, y: 0, size: 36, mode: "ghost", flash: 0.5 });
    drawBatonCells(f.ctx, [{ col: 0, row: 0, material: "white" }], { x: 0, y: 0, size: 36 });
    expect(f.count("fill")).toBeGreaterThan(50);
  });
});
