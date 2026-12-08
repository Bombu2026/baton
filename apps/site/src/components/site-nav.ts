import { LINKS } from '../config';
import { el } from '../dom';
import { formatPotAmount } from '../lib/format';
import { formatHms } from '../lib/time';
import type { PotReading } from '../pot/balance';
import { arrow, xMark } from './icons';

// The floating glass capsule of baton.meme: logo, section links, the X mark and the mint button.
// On phones the links give way to the two figures a player checks before a run: pot and clock.

export interface SiteNav {
  readonly node: HTMLElement;
  setPot(reading: PotReading): void;
  setRemaining(ms: number): void;
}

const EMPTY = '—';

function outbound(href: string, label: string, extraClass = ''): HTMLAnchorElement {
  return el('a', { class: `nav-link ${extraClass}`.trim(), href, target: '_blank', rel: 'noopener noreferrer' }, [label]);
}

/** `extra` closes the capsule on every screen size: the sound switch. */
export function siteNav(extra: HTMLElement): SiteNav {
  const pot = el('span', { class: 'nav-pot-num' }, [EMPTY]);
  const clock = el('span', { class: 'nav-clock-num' }, ['--:--:--']);

  const node = el('div', { class: 'nav-shell' }, [
    el('nav', { class: 'nav', 'aria-label': 'Baton Corporation' }, [
      el('a', { class: 'brand', href: '#game', 'aria-label': 'Baton Daily, back to the game' }, [
        el('img', { class: 'brand-logo', src: 'img/logo.webp', alt: '', width: 44, height: 44, decoding: 'async' }),
        el('span', { class: 'brand-name' }, ['Baton ', el('em', {}, ['Daily'])]),
      ]),
      el('div', { class: 'nav-sections' }, [outbound(LINKS.lore, 'Lore'), outbound(LINKS.generator, 'Meme generator')]),
      el('div', { class: 'nav-social' }, [
        el('a', { class: 'nav-link nav-x', href: LINKS.x, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Baton on X' }, [xMark()]),
        el('a', { class: 'nav-link', href: LINKS.community, target: '_blank', rel: 'noopener noreferrer' }, ['Community', arrow()]),
        el('a', { class: 'nav-dex', href: LINKS.dexscreener, target: '_blank', rel: 'noopener noreferrer' }, ['Dexscreener', arrow()]),
      ]),
      el('p', { class: 'nav-glance', 'aria-hidden': 'true' }, [
        el('span', { class: 'nav-pot' }, [pot, el('span', { class: 'nav-pot-unit' }, ['$BATON'])]),
        el('span', { class: 'nav-clock' }, [el('span', { class: 'live-dot' }), clock]),
      ]),
      extra,
    ]),
  ]);

  return {
    node,
    setPot(reading) {
      if (reading.kind === 'ok') pot.textContent = formatPotAmount(reading.amount);
      else if (reading.kind === 'error' && reading.last !== null) pot.textContent = formatPotAmount(reading.last);
      else pot.textContent = EMPTY;
    },
    setRemaining(ms) {
      clock.textContent = formatHms(ms);
    },
  };
}
