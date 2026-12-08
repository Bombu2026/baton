import { el } from '../dom';
import { formatPotAmount, truncateKey } from '../lib/format';
import { formatHms } from '../lib/time';
import type { PotReading } from '../pot/balance';
import { copyButton } from './copy-button';

// The pot, the clock and the donation address, on the black memo card of baton.meme's lore section.

export interface PotCard {
  readonly node: HTMLElement;
  setPot(reading: PotReading): void;
  /** `open` is false between the cutoff and midnight, while the clock counts to the next game. */
  setRemaining(ms: number, open: boolean): void;
}

const EMPTY = '—';

// Off mainnet only: a caution tag beside the donation label, so test tokens never pass for the real $BATON.
function sendHead(testBadge: string | null): HTMLElement {
  return el('div', { class: 'send-head' }, [
    el('p', { class: 'caps-label', id: 'send-label' }, ['Send $BATON here']),
    testBadge === null ? null : el('span', { class: 'network-badge' }, [testBadge]),
  ]);
}

function sendBlock(potAddress: string | null, testBadge: string | null): HTMLElement {
  if (potAddress === null) {
    return el('div', { class: 'pot-send' }, [sendHead(testBadge), el('p', { class: 'send-soon' }, ['Opens soon'])]);
  }
  const display = el('code', { class: 'send-address', title: potAddress }, [truncateKey(potAddress, 6, 6)]);
  return el('div', { class: 'pot-send' }, [
    sendHead(testBadge),
    el('div', { class: 'send-row' }, [display, copyButton({ value: potAddress, what: 'pot address', display, tone: 'gold' })]),
  ]);
}

/** `testBadge` is null on mainnet. */
export function potCard(potAddress: string | null, testBadge: string | null): PotCard {
  const amount = el('span', { class: 'pot-num' }, [EMPTY]);
  const stale = el('span', { class: 'pot-stale', hidden: true }, ['not refreshed']);
  const figure = el('p', { class: 'pot-figure' }, [amount, el('span', { class: 'pot-unit' }, ['$BATON']), stale]);
  const clockLabel = el('span', {}, ['Ends in']);
  const clock = el('time', { class: 'pot-clock-num' }, ['--:--:--']);

  const node = el('section', { id: 'pot', class: 'memo pot-card', 'aria-labelledby': 'pot-label' }, [
    el('header', { class: 'memo-top' }, [
      el('h2', { id: 'pot-label', class: 'memo-title' }, ["Today's pot"]),
      el('span', {}, ['Top score takes it']),
    ]),
    figure,
    el('p', { class: 'pot-clock' }, [el('span', { class: 'pot-clock-label caps-label' }, [el('span', { class: 'live-dot', 'aria-hidden': 'true' }), clockLabel]), clock]),
    sendBlock(potAddress, testBadge),
  ]);

  return {
    node,
    setPot(reading) {
      figure.setAttribute('aria-busy', String(reading.kind === 'loading'));
      stale.hidden = reading.kind !== 'error';
      if (reading.kind === 'ok') amount.textContent = formatPotAmount(reading.amount);
      else if (reading.kind === 'error') amount.textContent = reading.last === null ? EMPTY : formatPotAmount(reading.last);
      else amount.textContent = EMPTY;
    },
    setRemaining(ms, open) {
      const text = formatHms(ms);
      clockLabel.textContent = open ? 'Ends in' : 'Next game in';
      clock.textContent = text;
      clock.setAttribute('datetime', `PT${text.replace(':', 'H').replace(':', 'M')}S`);
    },
  };
}
