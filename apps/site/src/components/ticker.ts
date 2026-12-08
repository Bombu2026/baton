import { el } from '../dom';

// The mint band of baton.meme: bold capitals split by ✦, sliding left forever. Two identical groups
// make the loop seamless; the second one is hidden from screen readers.

const WORDS = ['One game a day', 'Top score takes the pot', 'No wallet to play', 'Pass the baton', 'Written by Baton Corporation'] as const;

function group(hidden: boolean): HTMLElement {
  const items = WORDS.flatMap((word) => [el('i', { 'aria-hidden': 'true' }, ['✦']), el('span', {}, [word])]);
  return el('div', { class: 'ticker-group', ...(hidden ? { 'aria-hidden': 'true' } : {}) }, items);
}

export function ticker(): HTMLElement {
  return el('div', { class: 'ticker' }, [
    el('div', { class: 'ticker-track' }, [group(false), group(true)]),
  ]);
}
