import type { SoundSink } from '@baton/engine';
import { el } from '../dom';
import { formatScore, truncateKey } from '../lib/format';
import type { Placement } from '../play/flow';
import type { GameInfo, PlayResult } from '../services/types';
import { countUp } from './count-up';
import { arrow, checkIcon } from './icons';
import { keyField } from './key-field';

// The layers drawn over the game: before a run (the game shows through), after it, and on failure.
// A tap on a layer outside an element marked `data-keep` starts the next run (see game-panel.ts).

export interface View {
  readonly node: HTMLElement;
  /** Where focus goes when the view replaces another one, or null to leave focus alone. */
  readonly focus: HTMLElement | null;
}

function eyebrow(text: string, attrs: Readonly<Record<string, string>> = {}): HTMLElement {
  return el('p', { ...attrs, class: 'stage-eyebrow' }, [el('span', { class: 'live-dot', 'aria-hidden': 'true' }), text]);
}

function walletLine(wallet: string, prefix: string, onChange: () => void): HTMLElement {
  const change = el('button', { type: 'button', class: 'text-link' }, ['Change']);
  change.addEventListener('click', onChange);
  return el('p', { class: 'wallet-line', 'data-keep': '' }, [
    el('span', { class: 'wallet-check', 'aria-hidden': 'true' }, [checkIcon()]),
    el('span', {}, [prefix]),
    el('code', { title: wallet }, [truncateKey(wallet)]),
    change,
  ]);
}

export interface ReadyOptions {
  readonly game: GameInfo;
  readonly eyebrow: string;
  readonly wallet: string | null;
  readonly canSave: boolean;
  /** Shows the address field instead of the wallet line, after "Change". */
  readonly editing: boolean;
  readonly onSave: (address: string) => Promise<string | null>;
  readonly onChangeWallet: () => void;
}

export function readyView(options: ReadyOptions): View {
  const { game, wallet } = options;
  const form = options.editing && options.canSave ? saveForm('Paste your Solana address', options.onSave) : null;
  const node = el('div', { class: 'ready' }, [
    el('div', { class: 'ready-center' }, [
      eyebrow(options.eyebrow),
      el('h2', { class: 'ready-title' }, [game.title]),
      el('p', { class: 'entry-pill' }, [
        el('span', { class: 'tap-ring', 'aria-hidden': 'true' }),
        el('span', { class: 'touch-only' }, ['Tap to play']),
        el('span', { class: 'kbd-only' }, ['Click to play']),
        arrow(),
      ]),
      el('p', { class: 'ready-hint' }, [el('span', { class: 'touch-only' }, [game.gesture]), el('span', { class: 'kbd-only' }, [game.gestureDesk])]),
    ]),
    form?.node ?? (wallet === null || !options.canSave ? null : walletLine(wallet, 'Saving as', options.onChangeWallet)),
  ]);
  return { node, focus: form?.input ?? null };
}

export type RankState = { readonly kind: 'pending' } | { readonly kind: 'failed' } | { readonly kind: 'placed'; readonly placement: Placement };

export function rankText(state: RankState): string {
  if (state.kind === 'pending') return 'Ranking…';
  if (state.kind === 'failed') return 'Rank unavailable';
  const { rank, saved, bestStands } = state.placement;
  if (rank === null) return 'Not on the board';
  if (bestStands === true) return `Your best still ranks #${rank}`;
  if (rank !== 1) return `#${rank} today`;
  return saved ? '#1 today. The pot is yours for now.' : '#1 today. Add your address to win the pot.';
}

export interface ResultOptions {
  readonly result: PlayResult;
  readonly wallet: string | null;
  readonly canSave: boolean;
  /** Resolves with a message when the wallet could not be saved, or null once it is. */
  readonly onSave: (address: string) => Promise<string | null>;
  readonly onChangeWallet: () => void;
  /** Open the address field straight away, for "Change". */
  readonly editing: boolean;
  /** A line under the wallet, when the address does not apply right away. */
  readonly note?: string;
  /** The first showing of a fresh result counts the score up, with these ticks. */
  readonly count?: { readonly sound: SoundSink | null; readonly animate: boolean };
  /** Where the run stands on its way to Arweave, on a network with a pot (publish-line.ts). */
  readonly publication?: HTMLElement;
}

export interface ResultView extends View {
  setRank(state: RankState): void;
  /** The address field, when the view shows one. */
  readonly input: HTMLInputElement | null;
}

function rejectedNote(result: PlayResult): HTMLElement | null {
  if (result.verdict.kind === 'valid') {
    // An unregistered run is covered by the line that says saving is not available here.
    const told = result.filing === 'failed' || result.filing === 'closed';
    return told && result.filingNote !== undefined ? el('p', { class: 'result-hint' }, [result.filingNote]) : null;
  }
  const reason = result.verdict.kind === 'invalid' ? result.verdict.reasons.join(' ') : result.verdict.reason;
  return el('p', { class: 'result-note', role: 'alert' }, [`Not counted: ${reason}`]);
}

function saveForm(label: string, onSave: (address: string) => Promise<string | null>): { readonly node: HTMLElement; readonly input: HTMLInputElement } {
  const submit = el('button', { type: 'submit', class: 'btn btn-mint btn-save' }, [el('span', {}, ['Save']), arrow()]);
  const field = keyField({ id: 'wallet-key', label, action: submit });
  const form = el('form', { class: 'save-card', novalidate: true, 'data-keep': '' }, [field.root]);
  let busy = false;
  const settle = (message: string | null): void => {
    busy = false;
    submit.removeAttribute('aria-disabled');
    if (message !== null) field.fail(message);
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy) return;
    const check = field.validate();
    if (!check.ok) {
      field.input.focus();
      return;
    }
    busy = true;
    submit.setAttribute('aria-disabled', 'true');
    onSave(check.value).then(settle, () => settle('Saving failed. Try again.'));
  });
  return { node: form, input: field.input };
}

export function resultView(options: ResultOptions): ResultView {
  const { result, wallet } = options;
  // The game's own reason for the end ("Hit a partition"), else the plain label.
  const heading = eyebrow(result.summary?.headline ?? 'Your score', { id: 'result-title', tabindex: '-1' });
  const facts = result.summary === undefined || result.summary.facts.length === 0 ? null : el('p', { class: 'result-facts' }, [result.summary.facts.join(' · ')]);
  const rank = el('p', { class: 'result-rank', 'aria-live': 'polite' }, [rankText({ kind: 'pending' })]);
  const form = options.canSave && (wallet === null || options.editing) ? saveForm('Paste your Solana address to save this score', options.onSave) : null;
  const saving = options.canSave
    ? (form?.node ?? (wallet === null ? null : walletLine(wallet, 'Saved as', options.onChangeWallet)))
    : el('p', { class: 'result-hint' }, ["Saving scores isn't available on this browser."]);
  const score = el('p', { class: 'result-score' }, [formatScore(result.score)]);
  if (options.count !== undefined) countUp(score, result.score, { ...options.count, format: formatScore });
  const node = el('div', { class: 'result', role: 'group', 'aria-labelledby': 'result-title' }, [
    heading,
    score,
    facts,
    rank,
    rejectedNote(result),
    options.publication ?? null,
    saving,
    options.note === undefined ? null : el('p', { class: 'result-hint' }, [options.note]),
    el('p', { class: 'again-hint' }, [el('span', { class: 'touch-only' }, ['Tap anywhere to play again']), el('span', { class: 'kbd-only' }, ['Click anywhere or press Space to play again'])]),
  ]);
  return {
    node,
    focus: options.editing && form !== null ? form.input : heading,
    input: form?.input ?? null,
    setRank(state) {
      rank.textContent = rankText(state);
    },
  };
}

export function errorView(error: unknown): View {
  const heading = el('h2', { class: 'ready-title', tabindex: '-1' }, ['The game stopped.']);
  const node = el('div', { class: 'result', role: 'alert' }, [
    heading,
    el('p', { class: 'result-note' }, [error instanceof Error ? error.message : 'Unknown error.']),
    el('p', { class: 'again-hint' }, ['Tap to try again']),
  ]);
  return { node, focus: heading };
}
