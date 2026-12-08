// The games draw their text on a canvas, and a canvas only uses a web font once it is loaded:
// text drawn earlier keeps the fallback, and the games bake some of it into cached layers. The
// page's @font-face rules declare the faces; this asks for the ones the canvas uses, once.

const CANVAS_FACES = ['800 16px Manrope', '700 16px "DM Sans"'] as const;
const SAMPLE = 'Baton 0123';
/** A font that never arrives must not keep the game from showing. */
const WAIT_LIMIT_MS = 2500;

let pending: Promise<void> | null = null;

export function canvasFontsReady(): Promise<void> {
  if (pending !== null) return pending;
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  if (fonts === undefined) return (pending = Promise.resolve());
  const loads = Promise.all(CANVAS_FACES.map((face) => fonts.load(face, SAMPLE))).then(
    () => undefined,
    () => undefined,
  );
  const limit = new Promise<void>((resolve) => window.setTimeout(resolve, WAIT_LIMIT_MS));
  pending = Promise.race([loads, limit]);
  return pending;
}
