import { describe, expect, test } from "bun:test";
import { attachStackInput, NOTCH_PACE_MS, SWIPE_STEP } from "./input";
import { CODE_DROP, CODE_LEFT, CODE_RIGHT, CODE_ROTATE } from "./rules";

type Listener = (event: Record<string, unknown>) => void;

class FakeTarget {
  readonly listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }
  fire(type: string, fields: Record<string, unknown>): { prevented: boolean } {
    const result = { prevented: false };
    const event = { ...fields, preventDefault: () => (result.prevented = true) };
    for (const listener of this.listeners.get(type) ?? []) listener(event);
    return result;
  }
  count(): number {
    return [...this.listeners.values()].reduce((n, set) => n + set.size, 0);
  }
}

function setup(withWindow = true) {
  const win = new FakeTarget();
  const canvas = Object.assign(new FakeTarget(), {
    style: { touchAction: "auto" },
    captured: [] as number[],
    setPointerCapture(id: number) {
      this.captured.push(id);
    },
    ownerDocument: { defaultView: withWindow ? win : null },
  });
  const codes: number[] = [];
  const coords: [number, number][] = [];
  const detach = attachStackInput(canvas as unknown as HTMLElement, (x, y) => ({ x, y }), (code, x, y) => {
    codes.push(code);
    coords.push([x, y]);
  });
  const pointer = (type: string, x: number, y: number, t: number, id = 1) =>
    canvas.fire(type, { clientX: x, clientY: y, timeStamp: t, pointerId: id });
  const key = (k: string, repeat = false) => win.fire("keydown", { key: k, repeat });
  return { canvas, win, codes, coords, detach, pointer, key };
}

describe("touch and mouse", () => {
  test("a short tap rotates", () => {
    const io = setup();
    expect(io.pointer("pointerdown", 100, 300, 0).prevented).toBe(true);
    io.pointer("pointerup", 103, 302, 120);
    expect(io.codes).toEqual([CODE_ROTATE]);
    expect(io.coords).toEqual([[0, 0]]);
    expect(io.canvas.captured).toEqual([1]);
  });

  test("a long press does nothing", () => {
    const io = setup();
    io.pointer("pointerdown", 100, 300, 0);
    io.pointer("pointerup", 100, 300, 900);
    expect(io.codes).toEqual([]);
  });

  test("a horizontal swipe moves one column per notch, paced for the engine", () => {
    const io = setup();
    io.pointer("pointerdown", 100, 300, 0);
    io.pointer("pointermove", 100 + SWIPE_STEP + 2, 302, 20);
    expect(io.codes).toEqual([CODE_RIGHT]);
    io.pointer("pointermove", 100 + 2 * SWIPE_STEP + 4, 302, 40);
    expect(io.codes).toEqual([CODE_RIGHT]);
    io.pointer("pointermove", 100 + 2 * SWIPE_STEP + 6, 302, 20 + NOTCH_PACE_MS);
    expect(io.codes).toEqual([CODE_RIGHT, CODE_RIGHT]);
    io.pointer("pointerup", 100 + 2 * SWIPE_STEP + 6, 302, 200);
    expect(io.codes).toEqual([CODE_RIGHT, CODE_RIGHT]);
  });

  test("a notch still pending when the finger lifts is sent if the pace allows", () => {
    const io = setup();
    io.pointer("pointerdown", 200, 300, 0);
    io.pointer("pointermove", 200 - SWIPE_STEP - 1, 300, 10);
    io.pointer("pointermove", 200 - 2 * SWIPE_STEP - 1, 300, 30);
    io.pointer("pointerup", 200 - 2 * SWIPE_STEP - 1, 300, 10 + NOTCH_PACE_MS);
    expect(io.codes).toEqual([CODE_LEFT, CODE_LEFT]);
  });

  test("a fast flick down drops, a slow drag or a swipe up does not", () => {
    const flick = setup();
    flick.pointer("pointerdown", 180, 200, 0);
    flick.pointer("pointermove", 182, 250, 40);
    flick.pointer("pointerup", 183, 300, 80);
    expect(flick.codes).toEqual([CODE_DROP]);
    const slow = setup();
    slow.pointer("pointerdown", 180, 200, 0);
    slow.pointer("pointermove", 182, 250, 300);
    slow.pointer("pointerup", 183, 300, 700);
    expect(slow.codes).toEqual([]);
    const up = setup();
    up.pointer("pointerdown", 180, 300, 0);
    up.pointer("pointermove", 180, 250, 30);
    up.pointer("pointerup", 180, 200, 60);
    expect(up.codes).toEqual([]);
  });

  test("a vertical gesture never moves sideways and a swipe never drops", () => {
    const io = setup();
    io.pointer("pointerdown", 180, 200, 0);
    io.pointer("pointermove", 185, 230, 20);
    io.pointer("pointermove", 180 + SWIPE_STEP + 5, 300, 40);
    io.pointer("pointerup", 180 + SWIPE_STEP + 5, 320, 60);
    expect(io.codes).toEqual([CODE_DROP]);
    const side = setup();
    side.pointer("pointerdown", 100, 200, 0);
    side.pointer("pointermove", 100 + SWIPE_STEP + 1, 205, 20);
    side.pointer("pointerup", 100 + SWIPE_STEP + 1, 290, 50);
    expect(side.codes).toEqual([CODE_RIGHT]);
  });

  test("a second finger, a stray move and a cancelled gesture are ignored", () => {
    const io = setup();
    io.pointer("pointermove", 300, 300, 5);
    io.pointer("pointerup", 300, 300, 6);
    io.pointer("pointerdown", 100, 300, 10, 1);
    io.pointer("pointerdown", 200, 300, 12, 2);
    io.pointer("pointerup", 200, 300, 40, 2);
    io.pointer("pointercancel", 100, 300, 50, 1);
    io.pointer("pointerup", 100, 300, 60, 1);
    expect(io.codes).toEqual([]);
  });
});

describe("keyboard", () => {
  test("arrows move and rotate, space and arrow down drop", () => {
    const io = setup();
    const handled = ["ArrowLeft", "ArrowRight", "ArrowUp", " ", "ArrowDown"].map((k) => io.key(k).prevented);
    expect(io.codes).toEqual([CODE_LEFT, CODE_RIGHT, CODE_ROTATE, CODE_DROP, CODE_DROP]);
    expect(handled).toEqual([true, true, true, true, true]);
  });

  test("held rotate and drop keys do not repeat, other keys pass through", () => {
    const io = setup();
    io.key("ArrowUp", true);
    io.key(" ", true);
    io.key("ArrowLeft", true);
    expect(io.key("a").prevented).toBe(false);
    expect(io.codes).toEqual([CODE_LEFT]);
  });

  test("works without a window, with touch only", () => {
    const io = setup(false);
    io.pointer("pointerdown", 100, 300, 0);
    io.pointer("pointerup", 100, 300, 50);
    expect(io.codes).toEqual([CODE_ROTATE]);
    io.detach();
  });
});

describe("detach", () => {
  test("removes every listener and restores the touch action", () => {
    const io = setup();
    expect(io.canvas.style.touchAction).toBe("none");
    expect(io.canvas.count()).toBeGreaterThan(0);
    expect(io.win.count()).toBe(1);
    io.detach();
    expect(io.canvas.count()).toBe(0);
    expect(io.win.count()).toBe(0);
    expect(io.canvas.style.touchAction).toBe("auto");
  });
});
