// A recording stand-in for CanvasRenderingContext2D, plus Path2D and OffscreenCanvas when Bun
// lacks them, so the renderer runs under `bun test` without a browser.

export interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
}

export interface FakeContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly calls: Call[];
  texts(): string[];
  fills(): string[];
}

const gradient = { addColorStop: (): void => undefined };
const IDENTITY = { a: 3, b: 0, c: 0, d: 3, e: 0, f: 0 };

export function fakeContext(): FakeContext {
  const calls: Call[] = [];
  const props = new Map<string, unknown>();
  const ctx = new Proxy(
    {},
    {
      get: (_t, prop) => {
        const name = String(prop);
        if (props.has(name)) return props.get(name);
        if (name === "canvas") return { width: 1080, height: 1920 };
        return (...args: unknown[]) => {
          calls.push({ name, args });
          if (name === "createLinearGradient" || name === "createRadialGradient") return gradient;
          if (name === "createPattern") return {};
          if (name === "measureText") return { width: String(args[0] ?? "").length * 10 };
          if (name === "getTransform") return IDENTITY;
          return undefined;
        };
      },
      set: (_t, prop, value) => {
        props.set(String(prop), value);
        calls.push({ name: `set:${String(prop)}`, args: [value] });
        return true;
      },
    },
  );
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    calls,
    texts: () => calls.filter((c) => c.name === "fillText").map((c) => String(c.args[0])),
    fills: () => calls.filter((c) => c.name === "set:fillStyle").map((c) => String(c.args[0]).toLowerCase()),
  };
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

class FakeOffscreenCanvas {
  readonly fake = fakeContext();
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext(): CanvasRenderingContext2D {
    return this.fake.ctx;
  }
}

/** Installs Path2D and OffscreenCanvas on globalThis when the runtime lacks them. */
export function installCanvasGlobals(): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.Path2D === "undefined") g.Path2D = FakePath2D;
  if (typeof g.OffscreenCanvas === "undefined") g.OffscreenCanvas = FakeOffscreenCanvas;
}

installCanvasGlobals();
