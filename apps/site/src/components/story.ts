import { LINKS } from '../config';
import { el } from '../dom';
import { arrow } from './icons';

// Below the fold, the lore section of baton.meme: a tight two-line title, three short lines and the
// official pictures as tilted photo prints. Every picture shows the dog and his baton.

interface Print {
  readonly src: string;
  readonly alt: string;
  readonly caption: string;
  readonly width: number;
  readonly height: number;
  readonly className: string;
}

const PRINTS: readonly Print[] = [
  {
    src: 'img/paws.webp',
    alt: 'Baton on a bare mattress with his baton, then in a seaside villa: paper paws, diamond paws',
    caption: 'Paper paws. Diamond paws.',
    width: 960,
    height: 536,
    className: 'print-paws',
  },
];

function print(item: Print): HTMLElement {
  return el('figure', { class: `meme-print ${item.className}` }, [
    el('img', { src: item.src, alt: item.alt, width: item.width, height: item.height, loading: 'lazy', decoding: 'async' }),
    el('figcaption', {}, [item.caption]),
  ]);
}

export function story(): HTMLElement {
  return el('section', { id: 'how', class: 'story', 'aria-labelledby': 'story-title' }, [
    el('div', { class: 'story-grid' }, [
      el('div', { class: 'story-copy' }, [
        el('h2', { id: 'story-title' }, ['One game a day.', el('br'), 'Top score takes ', el('em', {}, ['the\u00a0pot.'])]),
        el('p', {}, ['Tap the game and play. No wallet, no sign-up.']),
        el('p', {}, ['Want your score on the board? Paste your Solana address after a run. Nothing to connect, nothing to sign.']),
        el('p', {}, ['Anyone can send $BATON to the pot. When the day ends, the best score takes all of it.']),
        el('p', { class: 'policy' }, ['Welcome to Baton Corporation.']),
        el('a', { class: 'text-link', href: LINKS.lore, target: '_blank', rel: 'noopener noreferrer' }, ['Read the lore', arrow()]),
      ]),
      el('div', { class: 'story-prints' }, PRINTS.map(print)),
    ]),
    el('div', { class: 'meme-break' }, [
      el('figure', { class: 'meme-print print-dojo' }, [
        el('img', {
          src: 'img/dojo.webp',
          alt: 'Baton training with his baton in a green-lit dojo',
          width: 960,
          height: 536,
          loading: 'lazy',
          decoding: 'async',
        }),
      ]),
      el('figure', { class: 'wide-meme' }, [
        el('img', {
          src: 'img/unbothered.webp',
          alt: 'Baton asleep with his baton on a giant padlock while a robot tries to pick it',
          width: 960,
          height: 536,
          loading: 'lazy',
          decoding: 'async',
        }),
        el('figcaption', {}, [el('span', {}, ['Security status']), el('span', {}, ['Unbothered. No wallet to connect, nothing to sign.'])]),
      ]),
    ]),
  ]);
}
