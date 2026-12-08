import { el } from '../dom';
import type { Publisher, PublishState } from '../services/types';

// One quiet line under the result: where the run stands on its way to Arweave. The run is played
// and kept in this browser whatever this line says.

export interface PublishLine {
  readonly node: HTMLElement;
  /** Stops following the publisher, once the view is gone. */
  stop(): void;
}

export function publishText(state: PublishState): string | null {
  if (state.kind === 'none') return null;
  if (state.kind === 'working') return 'Publishing to Arweave…';
  if (state.kind === 'sent') return 'Published to Arweave.';
  return `Not published. ${state.message}`;
}

export function publishLine(publisher: Publisher, runId: string): PublishLine {
  // `data-keep`: a tap on Retry must not start the next run.
  const node = el('p', { class: 'result-hint publish-line', 'aria-live': 'polite', 'data-keep': '' });
  const paint = (): void => {
    const state = publisher.runState(runId);
    const text = publishText(state);
    node.hidden = text === null;
    if (state.kind !== 'failed') {
      node.replaceChildren(text ?? '');
      return;
    }
    const retry = el('button', { type: 'button', class: 'text-link' }, ['Retry']);
    retry.addEventListener('click', () => publisher.retry(runId));
    node.replaceChildren(`${text ?? ''} `, retry);
  };
  paint();
  return { node, stop: publisher.subscribe(paint) };
}
