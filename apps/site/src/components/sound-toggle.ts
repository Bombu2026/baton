import type { AudioBus } from '@baton/engine';
import { el, svg } from '../dom';

// The one sound switch of the page. The games and the result share one audio bus: it unlocks on
// the first gesture anywhere on the page and keeps its mute in this browser's storage.

function speaker(muted: boolean): SVGSVGElement {
  const waves = muted
    ? [svg('path', { d: 'M16 9.5l5 5M21 9.5l-5 5' })]
    : [svg('path', { d: 'M15.5 9a4.5 4.5 0 0 1 0 6' }), svg('path', { d: 'M18.5 6.5a8 8 0 0 1 0 11' })];
  return svg('svg', { class: 'icon icon-sound', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, [
    svg('path', { d: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4z' }),
    ...waves,
  ]);
}

export function soundToggle(bus: AudioBus): HTMLButtonElement {
  const button = el('button', { type: 'button', class: 'sound-toggle', 'aria-label': 'Mute sound' });
  const render = (): void => {
    const muted = bus.muted;
    button.setAttribute('aria-pressed', String(muted));
    button.title = muted ? 'Sound off' : 'Sound on';
    button.replaceChildren(speaker(muted));
  };
  button.addEventListener('click', () => {
    bus.toggleMute();
    render();
  });
  render();
  return button;
}
