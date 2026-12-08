import { sharedAudioBus, type EmitInput } from "@baton/engine";
import { createAimChannel, type AimChannel, type AimPreview } from "./aim";
import { CODE_THROW } from "./rules";
import { AIM_MAX, POWER_MAX } from "./rules-physics";

// One logical pixel of drag is one unit: x carries the sideways aim, y the upward power.
export const MIN_DRAG = 16;
export const KEY_AIM_STEP = 2;
export const KEY_POWER_STEP = 4;
export const KEY_START_POWER = 180;
const KEY_SHIFT_FACTOR = 5;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function quantizeDrag(dx: number, dy: number): AimPreview | null {
  const up = -dy;
  if (!(up >= MIN_DRAG)) return null;
  return { aim: clamp(Math.round(dx), -AIM_MAX, AIM_MAX), power: clamp(Math.round(up), 0, POWER_MAX) };
}

type ToLogical = (clientX: number, clientY: number) => { x: number; y: number };

interface Drag {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
}

function pointerControls(target: HTMLElement, toLogical: ToLogical, emit: EmitInput, channel: AimChannel) {
  let drag: Drag | null = null;
  const measure = (event: PointerEvent): AimPreview | null => {
    if (drag === null) return null;
    const point = toLogical(event.clientX, event.clientY);
    return quantizeDrag(point.x - drag.startX, point.y - drag.startY);
  };
  const down = (event: PointerEvent): void => {
    event.preventDefault();
    if (drag !== null) return;
    const point = toLogical(event.clientX, event.clientY);
    drag = { pointerId: event.pointerId, startX: point.x, startY: point.y };
    target.setPointerCapture?.(event.pointerId);
    channel.write(null);
  };
  const move = (event: PointerEvent): void => {
    if (drag === null || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    channel.write(measure(event));
  };
  const up = (event: PointerEvent): void => {
    if (drag === null || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    const aim = measure(event);
    drag = null;
    channel.write(null);
    if (aim !== null) emit(CODE_THROW, aim.aim, aim.power);
  };
  const cancel = (): void => {
    drag = null;
    channel.write(null);
  };
  return { pointerdown: down, pointermove: move, pointerup: up, pointercancel: cancel };
}

function keyboardControls(emit: EmitInput, channel: AimChannel) {
  let aim: AimPreview = { aim: 0, power: KEY_START_POWER };
  const nudge = (event: KeyboardEvent): AimPreview | null => {
    const step = event.shiftKey ? KEY_SHIFT_FACTOR : 1;
    if (event.key === "ArrowLeft") return { ...aim, aim: aim.aim - KEY_AIM_STEP * step };
    if (event.key === "ArrowRight") return { ...aim, aim: aim.aim + KEY_AIM_STEP * step };
    if (event.key === "ArrowUp") return { ...aim, power: aim.power + KEY_POWER_STEP * step };
    if (event.key === "ArrowDown") return { ...aim, power: aim.power - KEY_POWER_STEP * step };
    return null;
  };
  const keydown = (event: KeyboardEvent): void => {
    if (event.key === " " || event.code === "Space") {
      event.preventDefault();
      emit(CODE_THROW, aim.aim, aim.power);
      return;
    }
    const next = nudge(event);
    if (next === null) return;
    event.preventDefault();
    aim = { aim: clamp(next.aim, -AIM_MAX, AIM_MAX), power: clamp(next.power, MIN_DRAG, POWER_MAX) };
    channel.write(aim);
  };
  return { keydown };
}

// Touch and mouse first: a drag becomes one throw on release. Arrows and space for desktop tests.
export function attachInput(
  target: HTMLElement,
  toLogical: ToLogical,
  emit: EmitInput,
  channel: AimChannel = createAimChannel(),
): () => void {
  const pointer = pointerControls(target, toLogical, emit, channel);
  const keys = keyboardControls(emit, channel);
  const keyTarget: EventTarget = target.ownerDocument ?? target;
  const style: CSSStyleDeclaration | undefined = target.style;
  const previousTouchAction = style?.touchAction ?? "";
  if (style !== undefined) style.touchAction = "none";
  // The first touch also unlocks the page's audio, so the very first throw is heard.
  const releaseAudio = sharedAudioBus().unlockOn(target);
  target.addEventListener("pointerdown", pointer.pointerdown);
  target.addEventListener("pointermove", pointer.pointermove);
  target.addEventListener("pointerup", pointer.pointerup);
  target.addEventListener("pointercancel", pointer.pointercancel);
  keyTarget.addEventListener("keydown", keys.keydown as EventListener);
  return () => {
    target.removeEventListener("pointerdown", pointer.pointerdown);
    target.removeEventListener("pointermove", pointer.pointermove);
    target.removeEventListener("pointerup", pointer.pointerup);
    target.removeEventListener("pointercancel", pointer.pointercancel);
    keyTarget.removeEventListener("keydown", keys.keydown as EventListener);
    releaseAudio();
    if (style !== undefined) style.touchAction = previousTouchAction;
    channel.write(null);
  };
}
