import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./constants";

export interface Viewport {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly pixelRatio: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
}

// Fits the logical space inside a CSS box, centred, keeping its aspect ratio.
export function fitViewport(cssWidth: number, cssHeight: number, devicePixelRatio: number): Viewport {
  const pixelRatio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const width = Math.max(0, cssWidth);
  const height = Math.max(0, cssHeight);
  const scale = Math.min(width / LOGICAL_WIDTH, height / LOGICAL_HEIGHT);
  return {
    scale,
    offsetX: (width - LOGICAL_WIDTH * scale) / 2,
    offsetY: (height - LOGICAL_HEIGHT * scale) / 2,
    pixelRatio,
    pixelWidth: Math.round(width * pixelRatio),
    pixelHeight: Math.round(height * pixelRatio),
  };
}

export function toLogicalPoint(
  rect: { readonly left: number; readonly top: number },
  viewport: Viewport,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  return {
    x: (clientX - rect.left - viewport.offsetX) / viewport.scale,
    y: (clientY - rect.top - viewport.offsetY) / viewport.scale,
  };
}
