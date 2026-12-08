// A recording stand-in for CanvasRenderingContext2D, Path2D and OffscreenCanvas, so every
// drawing function can run under Bun without a browser.

import type { CanvasFactory, LayerCanvas } from "../src/scenes";
import type { Ctx } from "../src/kit";

export interface FakeContext {
  readonly ctx: Ctx;
  readonly calls: Map<string, number>;
  count(name: string): number;
  /** Fill and stroke calls: a measure of how much was actually drawn. */
  ink(): number;
}

const gradient = { addColorStop: (): void => undefined };

export function fakeContext(): FakeContext {
  const calls = new Map<string, number>();
  const state: Record<string | symbol, unknown> = {};
  const target = {};
  const proxy = new Proxy(target, {
    get(_t, prop) {
      if (prop in state) return state[prop];
      if (prop === "canvas") return { width: 1080, height: 1920 };
      return (...args: unknown[]) => {
        const name = String(prop);
        calls.set(name, (calls.get(name) ?? 0) + 1);
        if (name === "createLinearGradient" || name === "createRadialGradient" || name === "createConicGradient") return gradient;
        if (name === "createPattern") return {};
        if (name === "measureText") return { width: String(args[0] ?? "").length * 10 };
        if (name === "getTransform") return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
        return undefined;
      };
    },
    set(_t, prop, value) {
      state[prop] = value;
      return true;
    },
  });
  const ctx = proxy as unknown as Ctx;
  const count = (name: string): number => calls.get(name) ?? 0;
  return { ctx, calls, count, ink: () => count("fill") + count("stroke") + count("fillRect") + count("fillText") + count("strokeText") + count("drawImage") };
}

class FakePath2D {
  constructor(_init?: unknown) {}
  addPath(): void {}
  moveTo(): void {}
  lineTo(): void {}
  bezierCurveTo(): void {}
  quadraticCurveTo(): void {}
  arc(): void {}
  arcTo(): void {}
  ellipse(): void {}
  rect(): void {}
  roundRect(): void {}
  closePath(): void {}
}

class FakeOffscreenCanvas {
  readonly fake = fakeContext();
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext(): Ctx {
    return this.fake.ctx;
  }
}

/** Installs Path2D and OffscreenCanvas on globalThis when the runtime lacks them. */
export function installCanvasGlobals(): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.Path2D === "undefined") g.Path2D = FakePath2D;
  if (typeof g.OffscreenCanvas === "undefined") g.OffscreenCanvas = FakeOffscreenCanvas;
}

/** Canvas factory for layer caches that records how many canvases were made. */
export function fakeFactory(): { factory: CanvasFactory; made: () => number } {
  let made = 0;
  return {
    factory: (width, height) => {
      made++;
      return new FakeOffscreenCanvas(width, height) as unknown as LayerCanvas;
    },
    made: () => made,
  };
}

installCanvasGlobals();
