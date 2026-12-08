import type { EmitInput } from "@baton/engine";
import { TAP } from "./rules";

const PRIMARY_BUTTON = 0;
const SPIN_KEY = "Space";

// The rules ignore where the tap lands. Zero coordinates keep each tap at four encoded bytes.
export function attachHeliInput(
  target: HTMLElement,
  _toLogical: (clientX: number, clientY: number) => { x: number; y: number },
  emit: EmitInput,
): () => void {
  const keys = target.ownerDocument;
  const onPointer = (event: PointerEvent): void => {
    if (event.button !== PRIMARY_BUTTON) return;
    event.preventDefault();
    emit(TAP, 0, 0);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.code !== SPIN_KEY || event.repeat) return;
    event.preventDefault();
    emit(TAP, 0, 0);
  };
  target.addEventListener("pointerdown", onPointer);
  keys.addEventListener("keydown", onKey);
  return () => {
    target.removeEventListener("pointerdown", onPointer);
    keys.removeEventListener("keydown", onKey);
  };
}
