import { el } from '../dom';
import { announce } from './announce';
import { checkIcon, copyIcon } from './icons';

const CONFIRM_MS = 1600;

export interface CopyTarget {
  /** Full value written to the clipboard. */
  readonly value: string;
  /** What the value is, for the label: "pot address", "mint". */
  readonly what: string;
  /** The element showing the shortened value. It shows the full value if the clipboard is blocked. */
  readonly display: HTMLElement;
  /** Gold is kept for the pot address, as baton.meme keeps it for its money button. */
  readonly tone?: 'gold' | 'outline';
}

function selectText(node: HTMLElement): void {
  const selection = window.getSelection();
  if (selection === null) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  selection.removeAllRanges();
  selection.addRange(range);
}

// The clipboard can be missing (insecure context) or refused: the full value is then shown and
// selected so the user can copy it by hand.
function fallback(target: CopyTarget): void {
  target.display.textContent = target.value;
  target.display.classList.add('is-expanded');
  selectText(target.display);
  announce(`Copy blocked. The full ${target.what} is selected: copy it by hand.`);
}

export function copyButton(target: CopyTarget): HTMLButtonElement {
  const label = el('span', { class: 'copy-label' }, ['Copy']);
  const glyph = el('span', { class: 'copy-glyph' }, [copyIcon()]);
  const button = el('button', { type: 'button', class: `copy-btn copy-${target.tone ?? 'outline'}`, 'aria-label': `Copy the full ${target.what}` }, [
    glyph,
    label,
  ]);
  let reset = 0;

  const confirm = (): void => {
    window.clearTimeout(reset);
    button.classList.add('is-done');
    glyph.replaceChildren(checkIcon());
    label.textContent = 'Copied';
    announce(`${target.what.charAt(0).toUpperCase()}${target.what.slice(1)} copied.`);
    reset = window.setTimeout(() => {
      button.classList.remove('is-done');
      glyph.replaceChildren(copyIcon());
      label.textContent = 'Copy';
    }, CONFIRM_MS);
  };

  button.addEventListener('click', () => {
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (clipboard === undefined) {
      fallback(target);
      return;
    }
    clipboard.writeText(target.value).then(confirm, () => fallback(target));
  });
  return button;
}
