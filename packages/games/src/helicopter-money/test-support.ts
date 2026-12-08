import { sha256, utf8, type GameDefinition, type InputEvent } from "@baton/engine";

export const TAP_CODE = 1;

export function seedOf(label: string | number): Uint8Array {
  return sha256(utf8(`helicopter-money/test/${label}`));
}

export const tapAt = (tick: number, code = TAP_CODE): InputEvent => ({ tick, code, x: 0, y: 0 });

export interface LooseRun<S> {
  readonly state: S;
  readonly ticks: number;
  readonly consumed: number;
}

// Steps like simulate, but drops the inputs left after the end instead of failing.
export function playLoose<S>(def: GameDefinition<S>, seed: Uint8Array, events: readonly InputEvent[]): LooseRun<S> {
  let state = def.init(seed);
  let tick = 0;
  let next = 0;
  while (tick < def.maxTicks && !def.isOver(state)) {
    const start = next;
    while (next < events.length && events[next]!.tick === tick) next++;
    state = def.step(state, events.slice(start, next));
    tick++;
  }
  return { state, ticks: tick, consumed: next };
}

export function trimToEnd(events: readonly InputEvent[], ticks: number): readonly InputEvent[] {
  return events.filter((event) => event.tick < ticks);
}

export interface RecordedCall {
  readonly name: string;
  readonly args: readonly unknown[];
}

export interface FakeContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly calls: RecordedCall[];
  texts(): string[];
}

const GRADIENT = Object.freeze({ addColorStop: (): void => undefined });
const IDENTITY = Object.freeze({ a: 3, b: 0, c: 0, d: 3, e: 0, f: 0 });

// What a real context returns for the calls whose result the drawing code reads.
function answer(name: string, args: readonly unknown[]): unknown {
  if (name === "createLinearGradient" || name === "createRadialGradient" || name === "createConicGradient") return GRADIENT;
  if (name === "createPattern") return {};
  if (name === "measureText") return { width: String(args[0] ?? "").length * 10 };
  if (name === "getTransform") return IDENTITY;
  return undefined;
}

// A 2D context that accepts every call and property write, and records the calls (unless `record`
// is false, for long runs).
export function fakeContext(record = true): FakeContext {
  const calls: RecordedCall[] = [];
  const props: Record<string | symbol, unknown> = {};
  const handler: ProxyHandler<Record<string | symbol, unknown>> = {
    get: (target, prop) => {
      if (prop in target) return target[prop];
      if (prop === "canvas") return { width: 1080, height: 1920 };
      return (...args: unknown[]) => {
        if (record) calls.push({ name: String(prop), args });
        return answer(String(prop), args);
      };
    },
    set: (target, prop, value) => {
      target[prop] = value;
      return true;
    },
  };
  const ctx = new Proxy(props, handler) as unknown as CanvasRenderingContext2D;
  const texts = (): string[] =>
    calls.filter((call) => call.name === "fillText").map((call) => String(call.args[0]));
  return { ctx, calls, texts };
}

export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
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
  private readonly fake = fakeContext();
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext(): CanvasRenderingContext2D {
    return this.fake.ctx;
  }
}

/** Gives Bun the Path2D and OffscreenCanvas the art kit draws with, when it lacks them. */
export function installCanvasGlobals(): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.Path2D === "undefined") g.Path2D = FakePath2D;
  if (typeof g.OffscreenCanvas === "undefined") g.OffscreenCanvas = FakeOffscreenCanvas;
}
