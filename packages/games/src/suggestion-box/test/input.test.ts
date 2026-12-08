import { describe, expect, test } from "bun:test";
import { createAimChannel } from "../aim";
import { attachInput, KEY_AIM_STEP, KEY_POWER_STEP, KEY_START_POWER, MIN_DRAG, quantizeDrag } from "../input";
import { AIM_MAX, POWER_MAX } from "../rules-physics";
import { CODE_THROW } from "../rules";

type Listener = (event: unknown) => void;

interface FakeTarget {
  readonly element: HTMLElement;
  readonly style: { touchAction: string };
  count(): number;
  fire(type: string, event: Record<string, unknown>): void;
}

function fakeTarget(): FakeTarget {
  const listeners = new Map<string, Set<Listener>>();
  const style = { touchAction: "auto" };
  const element = {
    style,
    setPointerCapture: () => undefined,
    addEventListener: (type: string, listener: Listener) => {
      const set = listeners.get(type) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener: (type: string, listener: Listener) => listeners.get(type)?.delete(listener),
  };
  return {
    element: element as unknown as HTMLElement,
    style,
    count: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
    fire: (type, event) => {
      for (const listener of listeners.get(type) ?? []) listener({ pointerId: 1, preventDefault: () => undefined, ...event });
    },
  };
}

const identity = (x: number, y: number) => ({ x, y });

function setup() {
  const target = fakeTarget();
  const channel = createAimChannel();
  const emitted: [number, number, number][] = [];
  const detach = attachInput(target.element, identity, (code, x, y) => emitted.push([code, x, y]), channel);
  return { target, channel, emitted, detach };
}

function drag(t: FakeTarget, from: [number, number], to: [number, number]): void {
  t.fire("pointerdown", { clientX: from[0], clientY: from[1] });
  t.fire("pointermove", { clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2 });
  t.fire("pointerup", { clientX: to[0], clientY: to[1] });
}

describe("drag quantisation", () => {
  test("turns an upward drag into integer aim and power", () => {
    expect(quantizeDrag(30.4, -200.6)).toEqual({ aim: 30, power: 201 });
    expect(quantizeDrag(-45.5, -120)).toEqual({ aim: -45, power: 120 });
  });

  test("clamps long drags to the rule bounds", () => {
    expect(quantizeDrag(9999, -9999)).toEqual({ aim: AIM_MAX, power: POWER_MAX });
    expect(quantizeDrag(-9999, -MIN_DRAG)).toEqual({ aim: -AIM_MAX, power: MIN_DRAG });
  });

  test("a short or downward drag is not a throw", () => {
    expect(quantizeDrag(0, -(MIN_DRAG - 1))).toBeNull();
    expect(quantizeDrag(50, 80)).toBeNull();
  });
});

describe("pointer gesture", () => {
  test("emits one throw on release with the quantised drag", () => {
    const { target, emitted } = setup();
    drag(target, [180, 560], [220, 360]);
    expect(emitted).toEqual([[CODE_THROW, 40, 200]]);
  });

  test("shows the aim while dragging and clears it on release", () => {
    const { target, channel } = setup();
    target.fire("pointerdown", { clientX: 100, clientY: 500 });
    expect(channel.read()).toBeNull();
    target.fire("pointermove", { clientX: 90, clientY: 380 });
    expect(channel.read()).toEqual({ aim: -10, power: 120 });
    target.fire("pointerup", { clientX: 90, clientY: 380 });
    expect(channel.read()).toBeNull();
  });

  test("a tap, a downward drag or a cancelled drag emits nothing", () => {
    const { target, emitted, channel } = setup();
    drag(target, [180, 500], [182, 498]);
    drag(target, [180, 300], [180, 450]);
    target.fire("pointerdown", { clientX: 180, clientY: 560 });
    target.fire("pointermove", { clientX: 180, clientY: 300 });
    target.fire("pointercancel", {});
    expect(channel.read()).toBeNull();
    target.fire("pointerup", { clientX: 180, clientY: 300 });
    expect(emitted).toEqual([]);
  });

  test("ignores moves and releases without a press, and a second pointer", () => {
    const { target, emitted } = setup();
    target.fire("pointermove", { clientX: 180, clientY: 100 });
    target.fire("pointerup", { clientX: 180, clientY: 100 });
    target.fire("pointerdown", { clientX: 180, clientY: 560 });
    target.fire("pointerdown", { clientX: 10, clientY: 10, pointerId: 2 });
    target.fire("pointerup", { clientX: 0, clientY: 0, pointerId: 2 });
    target.fire("pointerup", { clientX: 180, clientY: 400 });
    expect(emitted).toEqual([[CODE_THROW, 0, 160]]);
  });
});

describe("keyboard", () => {
  test("arrows aim, space throws", () => {
    const { target, emitted, channel } = setup();
    target.fire("keydown", { key: "ArrowRight" });
    target.fire("keydown", { key: "ArrowRight" });
    target.fire("keydown", { key: "ArrowUp" });
    expect(channel.read()).toEqual({ aim: 2 * KEY_AIM_STEP, power: KEY_START_POWER + KEY_POWER_STEP });
    target.fire("keydown", { key: "ArrowLeft", shiftKey: true });
    target.fire("keydown", { key: "ArrowDown" });
    target.fire("keydown", { key: " " });
    expect(emitted).toEqual([[CODE_THROW, 2 * KEY_AIM_STEP - 5 * KEY_AIM_STEP, KEY_START_POWER]]);
  });

  test("keyboard aim stays inside the rule bounds and other keys do nothing", () => {
    const { target, emitted, channel } = setup();
    for (let i = 0; i < 400; i++) target.fire("keydown", { key: "ArrowLeft", shiftKey: true });
    for (let i = 0; i < 400; i++) target.fire("keydown", { key: "ArrowUp" });
    expect(channel.read()).toEqual({ aim: -AIM_MAX, power: POWER_MAX });
    for (let i = 0; i < 400; i++) target.fire("keydown", { key: "ArrowDown" });
    expect(channel.read()?.power).toBe(MIN_DRAG);
    target.fire("keydown", { key: "a" });
    target.fire("keydown", { key: "Enter" });
    expect(emitted).toEqual([]);
  });
});

describe("detach", () => {
  test("removes every listener, clears the aim and restores touch action", () => {
    const { target, detach, channel, emitted } = setup();
    expect(target.style.touchAction).toBe("none");
    expect(target.count()).toBeGreaterThan(0);
    target.fire("keydown", { key: "ArrowUp" });
    detach();
    expect(target.count()).toBe(0);
    expect(channel.read()).toBeNull();
    expect(target.style.touchAction).toBe("auto");
    drag(target, [180, 560], [180, 300]);
    expect(emitted).toEqual([]);
  });

  test("works with the three-argument signature of a game module", () => {
    const target = fakeTarget();
    const emitted: number[] = [];
    const detach = attachInput(target.element, identity, (code) => emitted.push(code));
    drag(target, [180, 560], [180, 300]);
    detach();
    expect(emitted).toEqual([CODE_THROW]);
  });
});
