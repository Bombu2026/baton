import type { EmitInput } from "@baton/engine";
import { CODE_DROP, CODE_LEFT, CODE_RIGHT, CODE_ROTATE } from "./rules";

// Distances are logical pixels (360 x 640), times are event timestamps in milliseconds.
export const SWIPE_STEP = 30;
// Notches of one swipe are spaced so that each lands at least 3 ticks after the previous
// input, the engine's minimum gap, even when frames run at 30 fps.
export const NOTCH_PACE_MS = 90;
const AXIS_LOCK_PX = 12;
const TAP_MAX_MS = 280;
const FLICK_MIN_PX = 48;
const FLICK_MIN_PX_PER_MS = 0.6;
// The rules read only the input code: coordinates are recorded as 0 to keep replays small.
const NO_COORD = 0;

type Axis = "none" | "x" | "y";

interface Gesture {
  readonly id: number;
  readonly x0: number;
  readonly y0: number;
  readonly t0: number;
  readonly anchorX: number;
  readonly axis: Axis;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

const KEY_CODES: Readonly<Record<string, number>> = {
  ArrowLeft: CODE_LEFT,
  ArrowRight: CODE_RIGHT,
  ArrowUp: CODE_ROTATE,
  " ": CODE_DROP,
  ArrowDown: CODE_DROP,
};
const REPEATABLE: ReadonlySet<number> = new Set([CODE_LEFT, CODE_RIGHT]);

function withAxis(g: Gesture, p: Point): Gesture {
  if (g.axis !== "none") return g;
  const dx = Math.abs(p.x - g.x0);
  const dy = Math.abs(p.y - g.y0);
  if (dx < AXIS_LOCK_PX && dy < AXIS_LOCK_PX) return g;
  return { ...g, axis: dx >= dy ? "x" : "y" };
}

const isFlick = (g: Gesture, p: Point, t: number): boolean => {
  const dy = p.y - g.y0;
  return dy >= FLICK_MIN_PX && dy >= FLICK_MIN_PX_PER_MS * Math.max(1, t - g.t0);
};

type Send = (code: number) => void;
type ToLogical = (clientX: number, clientY: number) => { x: number; y: number };
type Notcher = (g: Gesture, x: number, t: number) => Gesture;

interface PointerHandlers {
  readonly onDown: (event: PointerEvent) => void;
  readonly onMove: (event: PointerEvent) => void;
  readonly onUp: (event: PointerEvent) => void;
  readonly onCancel: (event: PointerEvent) => void;
}

// One column per notch of SWIPE_STEP, never two notches closer than NOTCH_PACE_MS.
function createNotcher(send: Send): Notcher {
  let lastNotchAt = Number.NEGATIVE_INFINITY;
  return (g, x, t) => {
    const offset = x - g.anchorX;
    if (Math.abs(offset) < SWIPE_STEP || t - lastNotchAt < NOTCH_PACE_MS) return g;
    lastNotchAt = t;
    send(offset > 0 ? CODE_RIGHT : CODE_LEFT);
    return { ...g, anchorX: g.anchorX + (offset > 0 ? SWIPE_STEP : -SWIPE_STEP) };
  };
}

function finishGesture(g: Gesture, p: Point, t: number, notch: Notcher, send: Send): void {
  if (g.axis === "x") notch(g, p.x, t);
  else if (g.axis === "y" && isFlick(g, p, t)) send(CODE_DROP);
  else if (g.axis === "none" && t - g.t0 <= TAP_MAX_MS) send(CODE_ROTATE);
}

function pointerHandlers(target: HTMLElement, toLogical: ToLogical, send: Send): PointerHandlers {
  const notch = createNotcher(send);
  let gesture: Gesture | null = null;
  const owns = (event: PointerEvent): boolean => gesture !== null && event.pointerId === gesture.id;
  return {
    onDown: (event) => {
      event.preventDefault();
      if (gesture !== null) return;
      target.setPointerCapture(event.pointerId);
      const p = toLogical(event.clientX, event.clientY);
      gesture = { id: event.pointerId, x0: p.x, y0: p.y, t0: event.timeStamp, anchorX: p.x, axis: "none" };
    },
    onMove: (event) => {
      if (gesture === null || !owns(event)) return;
      const p = toLogical(event.clientX, event.clientY);
      const g = withAxis(gesture, p);
      gesture = g.axis === "x" ? notch(g, p.x, event.timeStamp) : g;
    },
    onUp: (event) => {
      if (gesture === null || !owns(event)) return;
      const p = toLogical(event.clientX, event.clientY);
      const g = withAxis(gesture, p);
      gesture = null;
      finishGesture(g, p, event.timeStamp, notch, send);
    },
    onCancel: (event) => {
      if (owns(event)) gesture = null;
    },
  };
}

function keyHandler(send: Send): (event: KeyboardEvent) => void {
  return (event) => {
    const code = KEY_CODES[event.key];
    if (code === undefined) return;
    event.preventDefault();
    if (event.repeat && !REPEATABLE.has(code)) return;
    send(code);
  };
}

const POINTER_EVENTS = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;

export function attachStackInput(target: HTMLElement, toLogical: ToLogical, emit: EmitInput): () => void {
  const send: Send = (code) => emit(code, NO_COORD, NO_COORD);
  const handlers = pointerHandlers(target, toLogical, send);
  const byType = [handlers.onDown, handlers.onMove, handlers.onUp, handlers.onCancel];
  const onKey = keyHandler(send);
  const keyTarget = target.ownerDocument?.defaultView ?? null;
  const previousTouchAction = target.style.touchAction;
  target.style.touchAction = "none";
  POINTER_EVENTS.forEach((type, i) => target.addEventListener(type, byType[i]!));
  keyTarget?.addEventListener("keydown", onKey);
  return () => {
    POINTER_EVENTS.forEach((type, i) => target.removeEventListener(type, byType[i]!));
    keyTarget?.removeEventListener("keydown", onKey);
    target.style.touchAction = previousTouchAction;
  };
}
