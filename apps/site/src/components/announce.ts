import { el } from '../dom';

let region: HTMLElement | null = null;

/** Reads `message` to screen readers through one polite live region. */
export function announce(message: string): void {
  if (region === null || !region.isConnected) {
    region = el('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    document.body.append(region);
  }
  const live = region;
  live.textContent = '';
  requestAnimationFrame(() => {
    live.textContent = message;
  });
}
