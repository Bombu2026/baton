import { parsePubkey } from '@baton/engine';
import { el } from '../dom';
import { checkPubkey, PUBKEY_PROBLEM_MESSAGES } from '../lib/pubkey';
import { pubkeyMessage } from '../services/messages';

export type KeyCheck = { readonly ok: true; readonly value: string } | { readonly ok: false; readonly message: string };

export interface KeyField {
  readonly root: HTMLElement;
  readonly input: HTMLInputElement;
  validate(): KeyCheck;
  /** Shows a message that comes from elsewhere, such as a save that failed. */
  fail(message: string): void;
}

// The shape check catches pasted seed phrases and private keys first; the engine then checks
// that the address decodes to a usable key.
export function checkKey(raw: string): KeyCheck {
  const shape = checkPubkey(raw);
  if (!shape.ok) return { ok: false, message: PUBKEY_PROBLEM_MESSAGES[shape.problem] };
  const key = parsePubkey(shape.value);
  return key.ok ? { ok: true, value: shape.value } : { ok: false, message: pubkeyMessage(key.error) };
}

export interface KeyFieldOptions {
  readonly id: string;
  readonly label: string;
  readonly initial?: string;
  /** A control set inside the frame, after the input: the submit button. */
  readonly action?: HTMLElement;
}

export function keyField(options: KeyFieldOptions): KeyField {
  const { id, label } = options;
  const errorId = `${id}-error`;
  const input = el('input', {
    id,
    class: 'field-input',
    type: 'text',
    inputmode: 'text',
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    maxlength: 512,
    placeholder: 'Solana address',
  });
  input.value = options.initial ?? '';
  const frame = el('div', { class: 'field-frame' }, [input, options.action ?? null]);
  const error = el('p', { id: errorId, class: 'field-error', hidden: true, role: 'alert' });
  let touched = false;

  const show = (check: KeyCheck): void => {
    const message = check.ok ? null : check.message;
    frame.setAttribute('data-invalid', String(message !== null));
    input.setAttribute('aria-invalid', String(message !== null));
    if (message === null) input.removeAttribute('aria-describedby');
    else input.setAttribute('aria-describedby', errorId);
    error.textContent = message ?? '';
    error.hidden = message === null;
  };

  input.addEventListener('input', () => {
    if (touched) show(checkKey(input.value));
  });

  return {
    root: el('div', { class: 'field' }, [el('label', { class: 'field-label', for: id }, [label]), frame, error]),
    input,
    validate() {
      touched = true;
      const check = checkKey(input.value);
      show(check);
      return check;
    },
    fail(message) {
      show({ ok: false, message });
    },
  };
}
