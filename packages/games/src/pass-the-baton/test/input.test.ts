import { describe, expect, test } from "bun:test";
import { attachInput, KEYBOARD_TAP_X, KEYBOARD_TAP_Y } from "../input";
import { TAP } from "../rules-scoring";

type Handler = (event: Record<string, unknown>) => void;

interface FakeTarget {
  readonly listeners: Map<string, Set<Handler>>;
  addEventListener(type: string, handler: Handler): void;
  removeEventListener(type: string, handler: Handler): void;
  fire(type: string, event: Record<string, unknown>): void;
  count(): number;
}

function fakeTarget(): FakeTarget {
  const listeners = new Map<string, Set<Handler>>();
  return {
    listeners,
    addEventListener: (type, handler) => {
      const set = listeners.get(type) ?? new Set<Handler>();
      set.add(handler);
      listeners.set(type, set);
    },
    removeEventListener: (type, handler) => listeners.get(type)?.delete(handler),
    fire: (type, event) => {
      for (const handler of listeners.get(type) ?? []) handler(event);
    },
    count: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
  };
}

interface Rig {
  readonly element: FakeTarget;
  readonly doc: FakeTarget;
  readonly emitted: (readonly [number, number, number])[];
  readonly detach: () => void;
}

function rig(): Rig {
  const element = fakeTarget();
  const doc = fakeTarget();
  const emitted: (readonly [number, number, number])[] = [];
  const target = { ...element, ownerDocument: doc } as unknown as HTMLElement;
  const toLogical = (x: number, y: number): { x: number; y: number } => ({ x: x / 2, y: y / 2 });
  const detach = attachInput(target, toLogical, (code, x, y) => emitted.push([code, x, y]));
  return { element, doc, emitted, detach };
}

const pointer = (clientX: number, clientY: number, button = 0): Record<string, unknown> => {
  const event: Record<string, unknown> = { clientX, clientY, button, prevented: false };
  event.preventDefault = (): void => {
    event.prevented = true;
  };
  return event;
};

const key = (code: string, repeat = false): Record<string, unknown> => {
  const event: Record<string, unknown> = { code, key: code === "Space" ? " " : code, repeat, prevented: false };
  event.preventDefault = (): void => {
    event.prevented = true;
  };
  return event;
};

describe("pointer input", () => {
  test("a touch or a click anywhere emits one tap at the logical point", () => {
    const r = rig();
    const event = pointer(100, 300);
    r.element.fire("pointerdown", event);
    expect(r.emitted).toEqual([[TAP, 50, 150]]);
    expect(event.prevented).toBe(true);
  });

  test("a secondary mouse button is ignored", () => {
    const r = rig();
    r.element.fire("pointerdown", pointer(10, 10, 2));
    expect(r.emitted).toEqual([]);
  });
});

describe("keyboard input", () => {
  test("the space bar emits a tap at the centre of the stage", () => {
    const r = rig();
    const event = key("Space");
    r.doc.fire("keydown", event);
    expect(r.emitted).toEqual([[TAP, KEYBOARD_TAP_X, KEYBOARD_TAP_Y]]);
    expect(event.prevented).toBe(true);
  });

  test("a held space bar does not repeat", () => {
    const r = rig();
    r.doc.fire("keydown", key("Space", true));
    expect(r.emitted).toEqual([]);
  });

  test("other keys are ignored", () => {
    const r = rig();
    r.doc.fire("keydown", key("KeyA"));
    r.doc.fire("keydown", key("Enter"));
    expect(r.emitted).toEqual([]);
  });
});

describe("detach", () => {
  test("removes every listener", () => {
    const r = rig();
    expect(r.element.count() + r.doc.count()).toBe(2);
    r.detach();
    expect(r.element.count() + r.doc.count()).toBe(0);
    r.element.fire("pointerdown", pointer(1, 1));
    r.doc.fire("keydown", key("Space"));
    expect(r.emitted).toEqual([]);
  });
});
