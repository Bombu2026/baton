import { describe, expect, test } from "bun:test";
import { attachHeliInput } from "./input";
import { TAP } from "./rules";

type Listener = (event: FakeEvent) => void;

interface FakeEvent {
  readonly button?: number;
  readonly code?: string;
  readonly repeat?: boolean;
  prevented: boolean;
  preventDefault(): void;
}

interface FakeTarget {
  readonly listeners: Map<string, Set<Listener>>;
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
  fire(type: string, init: Omit<FakeEvent, "prevented" | "preventDefault">): FakeEvent;
  count(): number;
}

function fakeTarget(): FakeTarget {
  const listeners = new Map<string, Set<Listener>>();
  return {
    listeners,
    addEventListener: (type, listener) => listeners.set(type, (listeners.get(type) ?? new Set()).add(listener)),
    removeEventListener: (type, listener) => void listeners.get(type)?.delete(listener),
    fire: (type, init) => {
      const event: FakeEvent = { ...init, prevented: false, preventDefault: () => (event.prevented = true) };
      for (const listener of listeners.get(type) ?? []) listener(event);
      return event;
    },
    count: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

function setup() {
  const doc = fakeTarget();
  const element = Object.assign(fakeTarget(), { ownerDocument: doc });
  const emitted: (readonly [number, number, number])[] = [];
  const toLogical = (x: number, y: number) => ({ x, y });
  const detach = attachHeliInput(element as unknown as HTMLElement, toLogical, (code, x, y) => {
    emitted.push([code, x, y]);
  });
  return { doc, element, emitted, detach };
}

describe("input", () => {
  test("a touch or a primary click spins the rotor once, with zero coordinates", () => {
    const { element, emitted } = setup();
    const event = element.fire("pointerdown", { button: 0 });
    expect(emitted).toEqual([[TAP, 0, 0]]);
    expect(event.prevented).toBe(true);
  });

  test("a secondary click does nothing", () => {
    const { element, emitted } = setup();
    element.fire("pointerdown", { button: 2 });
    expect(emitted).toEqual([]);
  });

  test("the space bar spins the rotor, without key repeat", () => {
    const { doc, emitted } = setup();
    const event = doc.fire("keydown", { code: "Space", repeat: false });
    doc.fire("keydown", { code: "Space", repeat: true });
    doc.fire("keydown", { code: "KeyA", repeat: false });
    expect(emitted).toEqual([[TAP, 0, 0]]);
    expect(event.prevented).toBe(true);
  });

  test("detach removes every listener", () => {
    const { doc, element, detach, emitted } = setup();
    expect(element.count() + doc.count()).toBe(2);
    detach();
    expect(element.count() + doc.count()).toBe(0);
    element.fire("pointerdown", { button: 0 });
    doc.fire("keydown", { code: "Space", repeat: false });
    expect(emitted).toEqual([]);
  });
});
