import { el, svg } from '../dom';

// Line icons on a 24-unit grid. Decorative: the controls that use them carry the label.

function icon(className: string, children: readonly SVGElement[]): SVGSVGElement {
  return svg('svg', { class: `icon ${className}`, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, children);
}

/** The ↗ that closes every action of baton.meme. */
export function arrow(): HTMLElement {
  return el('span', { class: 'btn-arrow', 'aria-hidden': 'true' }, ['↗']);
}

export function copyIcon(): SVGSVGElement {
  return icon('icon-copy', [
    svg('rect', { x: 8.5, y: 8.5, width: 11, height: 11, rx: 1.5 }),
    svg('path', { d: 'M15.5 5.5v-.5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h.5' }),
  ]);
}

export function checkIcon(): SVGSVGElement {
  return icon('icon-check', [svg('path', { d: 'M4.5 12.5l5 5 10-11' })]);
}

export function crownIcon(): SVGSVGElement {
  return icon('icon-crown', [
    svg('path', { d: 'M3.5 8l4.5 4 4-7 4 7 4.5-4-2 10h-13z' }),
    svg('path', { d: 'M5.5 21h13' }),
  ]);
}

/** The X logo, filled, as baton.meme shows it in its navigation. */
export function xMark(): SVGSVGElement {
  return svg('svg', { class: 'icon-x', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, [
    svg('path', {
      d: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
    }),
  ]);
}
