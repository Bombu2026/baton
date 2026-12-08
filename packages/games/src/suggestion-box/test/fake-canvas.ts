// Recording stand-ins for the 2D context, Path2D and off-screen canvases, so the renderer runs
// under Bun. Every call is counted, every drawn text kept, every number checked to be finite.

import type { CanvasFactory, LayerCanvas } from "@baton/art";

export interface FakeContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly calls: string[];
  readonly texts: string[];
  count(name: string): number;
}

const gradient = { addColorStop: (): void => undefined };

export function fakeContext(transformScale = 2): FakeContext {
  const calls: string[] = [];
  const texts: string[] = [];
  const state: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop in state) return state[prop];
        if (prop === "canvas") return { width: 720, height: 1280 };
        return (...args: unknown[]) => {
          const name = String(prop);
          calls.push(name);
          for (const arg of args) {
            if (typeof arg === "number" && !Number.isFinite(arg)) throw new Error(`${name} got ${arg}`);
          }
          if (name === "fillText" || name === "strokeText") texts.push(String(args[0]));
          if (name === "createLinearGradient" || name === "createRadialGradient") return gradient;
          if (name === "measureText") return { width: String(args[0] ?? "").length * 10 };
          if (name === "getTransform") return { a: transformScale, b: 0, c: 0, d: transformScale, e: 0, f: 0 };
          return undefined;
        };
      },
      set(_t, prop, value) {
        state[prop] = value;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, texts, count: (name) => calls.filter((c) => c === name).length };
}

class FakePath2D {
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

/** Installs Path2D when the runtime lacks it. */
export function installPath2D(): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.Path2D === "undefined") g.Path2D = FakePath2D;
}

/** Off-screen canvases backed by recording contexts; counts how many were made. */
export function fakeFactory(): { readonly factory: CanvasFactory; made(): number } {
  let made = 0;
  const factory: CanvasFactory = (width, height) => {
    made++;
    const fake = fakeContext(1);
    return { width, height, getContext: () => fake.ctx } as unknown as LayerCanvas;
  };
  return { factory, made: () => made };
}
