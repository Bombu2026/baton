import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@baton/engine';

// Portrait stage shared by every game: a 360×640 logical frame scaled to fit the screen.

/** Sizes `stage` to the largest 360×640 box that fits inside `area`. Returns a cleanup. */
export function fitStage(stage: HTMLElement, area: HTMLElement, padding = 8): () => void {
  const apply = (): void => {
    const width = Math.max(0, area.clientWidth - padding * 2);
    const height = Math.max(0, area.clientHeight - padding * 2);
    const scale = Math.min(width / LOGICAL_WIDTH, height / LOGICAL_HEIGHT);
    stage.style.width = `${Math.floor(LOGICAL_WIDTH * scale)}px`;
    stage.style.height = `${Math.floor(LOGICAL_HEIGHT * scale)}px`;
  };
  const observer = new ResizeObserver(apply);
  observer.observe(area);
  apply();
  return () => observer.disconnect();
}

/**
 * Mounts the canvas a game runs on. It fills `container`; the engine sizes its backing store
 * and maps the 360×640 logical frame onto it every frame. It takes focus so Space reaches the game.
 */
export function mountGameCanvas(container: HTMLElement, label: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-roledescription', 'game');
  canvas.setAttribute('aria-label', label);
  canvas.tabIndex = 0;
  container.replaceChildren(canvas);
  // Focus for assistive tech and keys, without a ring: the frame already shows where play is.
  canvas.focus({ preventScroll: true, focusVisible: false });
  return canvas;
}
