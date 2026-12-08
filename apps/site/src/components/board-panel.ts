import type { Winner } from '../board/standing';
import { el, prefersReducedMotion } from '../dom';
import { formatScore, truncateKey } from '../lib/format';
import type { BoardSource } from '../services/types';
import { crownIcon } from './icons';

// Today's leaderboard on the studio panel of baton.meme: the leader on a mint wash with its crown,
// the next rows below, yesterday's winner in the footer.

export interface BoardRow {
  readonly rank: number;
  /** The wallet address, or null for a run played as a guest. */
  readonly who: string | null;
  readonly score: number;
  readonly mine: boolean;
}

export interface BoardPanel {
  readonly node: HTMLElement;
  /** The line under the title, e.g. "Today · Stack Ranking". */
  setGameTitle(title: string): void;
  loading(): void;
  /** `quiet`: a background refresh, painted without the entry animation. */
  show(rows: readonly BoardRow[], quiet?: boolean): void;
  /** The line under the board that says where the scores come from. */
  setSource(source: BoardSource): void;
  failed(): void;
  setYesterday(winner: Winner | null): void;
  /** Hides the address prompt on a browser that cannot save scores. */
  setCanSave(canSave: boolean): void;
}

const STAGGER_MS = 35;
const GUEST = 'Guest';

/** `localOnly`: the board can only ever see this browser, so `local` needs saying. */
export function boardNote(source: BoardSource, localOnly: boolean): string | null {
  if (source === 'arweave') return 'Scores from Arweave, replayed in your browser.';
  if (source === 'partial') return 'Arweave answered in part. Some scores may be missing.';
  if (source === 'saturated') return 'Too many deposits on Arweave today. Nobody is paid: the pot rolls over.';
  if (source === 'fallback') return 'Arweave did not answer. Scores from this browser only.';
  return localOnly ? 'Scores from this browser only, until publishing opens.' : null;
}

// The player's own guest row says, in a word, that it cannot win, and opens the address field.
function addressAsk(onAsk: () => void): HTMLElement {
  const ask = el('button', { type: 'button', class: 'text-link board-ask' }, ['Add your address']);
  ask.addEventListener('click', onAsk);
  return el('span', { class: 'board-unpaid' }, [el('span', {}, ["Guest runs can't win."]), ask]);
}

function who(row: BoardRow, onAsk: (() => void) | null): HTMLElement {
  const line = el('span', { class: 'board-who' }, [
    row.who === null ? el('span', { class: 'board-guest' }, [GUEST]) : el('code', { class: 'board-key', title: row.who }, [truncateKey(row.who)]),
    row.mine ? el('span', { class: 'you-tag' }, ['You']) : null,
  ]);
  if (!row.mine || row.who !== null || onAsk === null) return line;
  return el('span', { class: 'board-who-stack' }, [line, addressAsk(onAsk)]);
}

function crown(): HTMLElement {
  return el('span', { class: 'leader-crown' }, [crownIcon()]);
}

function leaderBlock(top: BoardRow, onAsk: (() => void) | null): HTMLElement {
  return el('div', { class: top.mine ? 'board-leader is-you' : 'board-leader' }, [
    crown(),
    el('div', { class: 'leader-text' }, [el('p', { class: 'caps-label leader-label' }, ['Winning now']), who(top, onAsk)]),
    el('p', { class: 'leader-score' }, [formatScore(top.score), el('span', { class: 'sr-only' }, [' points'])]),
  ]);
}

function emptyBlock(): HTMLElement {
  return el('div', { class: 'board-leader is-empty' }, [
    crown(),
    el('div', { class: 'leader-text' }, [
      el('p', { class: 'caps-label leader-label' }, ['No score yet']),
      el('p', { class: 'leader-empty' }, ['The first run takes the crown.']),
    ]),
  ]);
}

function row(entry: BoardRow, index: number, onAsk: (() => void) | null): HTMLElement {
  const item = el('li', { class: entry.mine ? 'board-row is-you' : 'board-row' }, [
    el('span', { class: 'board-rank' }, [String(entry.rank)]),
    who(entry, onAsk),
    el('span', { class: 'board-score' }, [formatScore(entry.score), el('span', { class: 'sr-only' }, [' points'])]),
  ]);
  item.style.setProperty('--enter-delay', `${index * STAGGER_MS}ms`);
  return item;
}

/** `onAsk` opens the address field; null on a browser that cannot save scores. */
export function boardPanel(localOnly: boolean, onAsk: () => void): BoardPanel {
  let ask: (() => void) | null = onAsk;
  const subtitle = el('p', { class: 'board-sub caps-label' }, ['Today']);
  const body = el('div', { class: 'board-body', 'aria-live': 'polite' });
  const yesterday = el('div', { class: 'board-yesterday', hidden: true });
  const note = el('p', { class: 'board-note' });
  const setSource = (source: BoardSource): void => {
    const text = boardNote(source, localOnly);
    note.hidden = text === null;
    note.textContent = text ?? '';
  };
  setSource('local');

  const node = el('aside', { id: 'board', class: 'board', 'aria-labelledby': 'board-title' }, [
    el('header', { class: 'board-head' }, [el('h2', { id: 'board-title', class: 'board-title' }, ['Leaderboard']), subtitle]),
    body,
    el('div', { class: 'board-mascot', 'aria-hidden': 'true' }, [
      el('img', { src: 'img/dog.webp', alt: '', width: 512, height: 512, loading: 'lazy', decoding: 'async' }),
    ]),
    el('footer', { class: 'board-foot' }, [yesterday, note]),
  ]);

  const animate = (): void => {
    if (prefersReducedMotion()) return;
    body.classList.remove('is-entering');
    void body.offsetWidth;
    body.classList.add('is-entering');
  };

  return {
    node,
    setGameTitle(title) {
      subtitle.textContent = title;
    },
    loading() {
      body.setAttribute('aria-busy', 'true');
      body.classList.add('is-loading');
    },
    setSource,
    show(rows, quiet = false) {
      body.removeAttribute('aria-busy');
      body.classList.remove('is-loading');
      const [top, ...rest] = rows;
      if (top === undefined) {
        body.replaceChildren(emptyBlock());
        return;
      }
      body.replaceChildren(
        leaderBlock(top, ask),
        rest.length === 0 ? '' : el('ol', { class: 'board-list', 'aria-label': 'Next best scores' }, rest.map((entry, index) => row(entry, index, ask))),
      );
      if (!quiet) animate();
    },
    failed() {
      body.removeAttribute('aria-busy');
      body.classList.remove('is-loading');
      body.replaceChildren(el('p', { class: 'board-error', role: 'alert' }, ['The leaderboard did not load.']));
    },
    setCanSave(canSave) {
      ask = canSave ? onAsk : null;
    },
    setYesterday(winner) {
      yesterday.hidden = winner === null;
      if (winner === null) return;
      yesterday.replaceChildren(
        el('span', { class: 'yesterday-crown', 'aria-hidden': 'true' }, [crownIcon()]),
        el('span', { class: 'yesterday-text' }, [
          el('span', { class: 'caps-label' }, ["Yesterday's winner"]),
          winner.wallet === null
            ? el('span', { class: 'board-guest' }, [GUEST])
            : el('code', { class: 'board-key', title: winner.wallet }, [truncateKey(winner.wallet)]),
        ]),
        el('span', { class: 'yesterday-score' }, [formatScore(winner.score), el('span', { class: 'sr-only' }, [' points'])]),
      );
    },
  };
}
