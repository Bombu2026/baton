import type { FrameClock } from "../src/host/run-game";

export class ManualClock implements FrameClock {
  time = 0;
  pending: ((time: number) => void) | null = null;
  cancelled = 0;

  now(): number {
    return this.time;
  }

  request(callback: (time: number) => void): number {
    this.pending = callback;
    return 1;
  }

  cancel(): void {
    this.pending = null;
    this.cancelled++;
  }

  advance(ms: number): void {
    this.time += ms;
    const callback = this.pending;
    this.pending = null;
    callback?.(this.time);
  }
}

type Listener = (event: { clientX: number; clientY: number; preventDefault(): void }) => void;

export interface FakeCanvas {
  readonly element: HTMLCanvasElement;
  readonly listeners: Map<string, Set<Listener>>;
  readonly calls: string[];
  tap(clientX: number, clientY: number): void;
  width(): number;
  height(): number;
}

export function fakeCanvas(cssWidth: number, cssHeight: number, withContext = true): FakeCanvas {
  const listeners = new Map<string, Set<Listener>>();
  const calls: string[] = [];
  const context = new Proxy<Record<string | symbol, unknown>>(
    {},
    {
      get: (target, prop) => (prop in target ? target[prop] : (..._args: unknown[]) => calls.push(String(prop))),
      set: (target, prop, value) => {
        target[prop] = value;
        return true;
      },
    },
  );
  const surface = {
    width: 300,
    height: 150,
    getContext: () => (withContext ? context : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: cssWidth, height: cssHeight }),
    addEventListener: (type: string, listener: Listener) => {
      const set = listeners.get(type) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener: (type: string, listener: Listener) => listeners.get(type)?.delete(listener),
  };
  return {
    element: surface as unknown as HTMLCanvasElement,
    listeners,
    calls,
    tap: (clientX, clientY) => {
      for (const listener of listeners.get("pointerdown") ?? []) listener({ clientX, clientY, preventDefault: () => {} });
    },
    width: () => surface.width,
    height: () => surface.height,
  };
}
