export interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
}

export interface FakeContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly calls: Call[];
  readonly props: Map<string, unknown[]>;
  names(): string[];
  count(name: string): number;
  texts(): string[];
  depth(): number;
}

export function fakeContext(): FakeContext {
  const calls: Call[] = [];
  const props = new Map<string, unknown[]>();
  let depth = 0;
  const target: Record<string | symbol, unknown> = {
    save: () => {
      depth++;
      calls.push({ name: "save", args: [] });
    },
    restore: () => {
      depth--;
      calls.push({ name: "restore", args: [] });
    },
    measureText: (text: string) => ({ width: String(text).length * 8 }),
  };
  const ctx = new Proxy(target, {
    get: (t, prop) =>
      prop in t ? t[prop] : (...args: unknown[]) => calls.push({ name: String(prop), args }),
    set: (t, prop, value) => {
      t[prop] = value;
      const list = props.get(String(prop)) ?? [];
      list.push(value);
      props.set(String(prop), list);
      return true;
    },
  });
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    calls,
    props,
    names: () => calls.map((c) => c.name),
    count: (name) => calls.filter((c) => c.name === name).length,
    texts: () => calls.filter((c) => c.name === "fillText").map((c) => String(c.args[0])),
    depth: () => depth,
  };
}

// mulberry32: small seeded generator for reproducible display randomness in tests.
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type ParamEvent = readonly [kind: string, value: number, time: number];

export class FakeParam {
  value: number;
  readonly events: ParamEvent[] = [];
  constructor(value: number) {
    this.value = value;
  }
  setValueAtTime(value: number, time: number): this {
    this.events.push(["set", value, time]);
    this.value = value;
    return this;
  }
  linearRampToValueAtTime(value: number, time: number): this {
    this.events.push(["linear", value, time]);
    return this;
  }
  exponentialRampToValueAtTime(value: number, time: number): this {
    if (!(value > 0)) throw new RangeError("exponential ramp needs a positive target");
    this.events.push(["exp", value, time]);
    return this;
  }
  setTargetAtTime(value: number, time: number, constant: number): this {
    this.events.push(["target", value, time + constant * 0]);
    return this;
  }
  cancelScheduledValues(time: number): this {
    this.events.push(["cancel", 0, time]);
    return this;
  }
}

export class FakeNode {
  readonly connections: unknown[] = [];
  connect<T>(node: T): T {
    this.connections.push(node);
    return node;
  }
  disconnect(): void {}
}

export class FakeSource extends FakeNode {
  readonly started: number[] = [];
  readonly stopped: number[] = [];
  start(time = 0): void {
    this.started.push(time);
  }
  stop(time = 0): void {
    this.stopped.push(time);
  }
}

export class FakeOscillator extends FakeSource {
  type = "sine";
  readonly frequency = new FakeParam(440);
  readonly detune = new FakeParam(0);
}

export class FakeBufferSource extends FakeSource {
  buffer: unknown = null;
  loop = false;
  readonly playbackRate = new FakeParam(1);
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
}

export class FakeFilter extends FakeNode {
  type = "lowpass";
  readonly frequency = new FakeParam(350);
  readonly Q = new FakeParam(1);
}

export class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam(-24);
  readonly knee = new FakeParam(30);
  readonly ratio = new FakeParam(12);
  readonly attack = new FakeParam(0.003);
  readonly release = new FakeParam(0.25);
}

export class FakeAudioContext {
  state: "suspended" | "running" | "closed" = "suspended";
  resumeTo: "suspended" | "running" = "running";
  currentTime = 0;
  readonly sampleRate = 48_000;
  readonly destination = new FakeNode();
  readonly oscillators: FakeOscillator[] = [];
  readonly gains: FakeGain[] = [];
  readonly filters: FakeFilter[] = [];
  readonly sources: FakeBufferSource[] = [];
  readonly compressors: FakeCompressor[] = [];
  resumeCalls = 0;

  resume(): Promise<void> {
    this.resumeCalls++;
    return Promise.resolve().then(() => {
      if (this.state !== "closed") this.state = this.resumeTo;
    });
  }
  createOscillator(): FakeOscillator {
    const node = new FakeOscillator();
    this.oscillators.push(node);
    return node;
  }
  createGain(): FakeGain {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }
  createBiquadFilter(): FakeFilter {
    const node = new FakeFilter();
    this.filters.push(node);
    return node;
  }
  createBufferSource(): FakeBufferSource {
    const node = new FakeBufferSource();
    this.sources.push(node);
    return node;
  }
  createDynamicsCompressor(): FakeCompressor {
    const node = new FakeCompressor();
    this.compressors.push(node);
    return node;
  }
  createBuffer(channels: number, length: number, sampleRate: number): unknown {
    const data = new Float32Array(length);
    return { numberOfChannels: channels, length, sampleRate, getChannelData: () => data };
  }
  asAudioContext(): AudioContext {
    return this as unknown as AudioContext;
  }
}

export class MemoryStorage {
  readonly data = new Map<string, string>();
  writes = 0;
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.writes++;
    this.data.set(key, value);
  }
}

export const throwingStorage = {
  getItem(): string | null {
    throw new Error("storage blocked");
  },
  setItem(): void {
    throw new Error("storage blocked");
  },
};

type Handler = (event: unknown) => void;

export class FakeTarget {
  readonly listeners = new Map<string, Set<Handler>>();
  addEventListener(type: string, handler: Handler): void {
    const set = this.listeners.get(type) ?? new Set<Handler>();
    set.add(handler);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, handler: Handler): void {
    this.listeners.get(type)?.delete(handler);
  }
  dispatch(type: string, extra: Readonly<Record<string, unknown>> = {}): void {
    for (const handler of [...(this.listeners.get(type) ?? [])]) handler({ ...extra, type });
  }
  total(): number {
    let n = 0;
    for (const set of this.listeners.values()) n += set.size;
    return n;
  }
  asEventTarget(): EventTarget {
    return this as unknown as EventTarget;
  }
}
