import { LOGICAL_HEIGHT, LOGICAL_WIDTH, type EmitInput } from "@baton/engine";
import { TAP } from "./rules-scoring";

export const KEYBOARD_TAP_X = LOGICAL_WIDTH / 2;
export const KEYBOARD_TAP_Y = LOGICAL_HEIGHT / 2;
const PRIMARY_BUTTON = 0;

type ToLogical = (clientX: number, clientY: number) => { x: number; y: number };

const isSpace = (event: KeyboardEvent): boolean => event.code === "Space" || event.key === " ";

// One gesture: a tap anywhere on the stage, or the space bar on a computer.
export function attachInput(target: HTMLElement, toLogical: ToLogical, emit: EmitInput): () => void {
  const onPointerDown = (event: PointerEvent): void => {
    if (event.button > PRIMARY_BUTTON) return;
    event.preventDefault();
    const point = toLogical(event.clientX, event.clientY);
    emit(TAP, point.x, point.y);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!isSpace(event)) return;
    event.preventDefault();
    if (event.repeat) return;
    emit(TAP, KEYBOARD_TAP_X, KEYBOARD_TAP_Y);
  };
  const keys = target.ownerDocument;
  target.addEventListener("pointerdown", onPointerDown);
  keys.addEventListener("keydown", onKeyDown);
  return () => {
    target.removeEventListener("pointerdown", onPointerDown);
    keys.removeEventListener("keydown", onKeyDown);
  };
}
