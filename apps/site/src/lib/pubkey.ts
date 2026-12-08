import { BATON_MINT } from '../config';

// Local shape check only. The engine does the strict check (32 bytes, curve) later.
const BASE58_PATTERN = /^[1-9A-HJ-NP-Za-km-z]+$/;
const PUBKEY_MIN_LENGTH = 32;
const PUBKEY_MAX_LENGTH = 44;
const SECRET_KEY_MIN_LENGTH = 64;
const SEED_PHRASE_MIN_WORDS = 12;
// The System Program. Valid base58, but no player owns it.
const SYSTEM_PROGRAM = '11111111111111111111111111111111';

export type PubkeyProblem = 'empty' | 'seed-phrase' | 'secret-key' | 'whitespace' | 'charset' | 'length' | 'mint' | 'system';

export type PubkeyCheck =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly problem: PubkeyProblem };

const fail = (problem: PubkeyProblem): PubkeyCheck => ({ ok: false, problem });

export function checkPubkey(input: string): PubkeyCheck {
  const value = input.trim();
  if (value === '') return fail('empty');

  const words = value.split(/\s+/);
  if (words.length >= SEED_PHRASE_MIN_WORDS) return fail('seed-phrase');
  if (words.length > 1) return fail('whitespace');
  if (value.startsWith('[')) return fail('secret-key');
  if (!BASE58_PATTERN.test(value)) return fail('charset');
  if (value.length >= SECRET_KEY_MIN_LENGTH) return fail('secret-key');
  if (value.length < PUBKEY_MIN_LENGTH || value.length > PUBKEY_MAX_LENGTH) return fail('length');
  if (value === BATON_MINT) return fail('mint');
  if (value === SYSTEM_PROGRAM) return fail('system');
  return { ok: true, value };
}

export function isPlausiblePubkey(input: string): boolean {
  return checkPubkey(input).ok;
}

export const PUBKEY_PROBLEM_MESSAGES: Readonly<Record<PubkeyProblem, string>> = {
  empty: 'HR needs an address. Paste your Solana wallet address.',
  'seed-phrase':
    'That looks like a seed phrase. Never paste it anywhere, here included. Clear the field and move your funds if you shared it.',
  'secret-key': 'That looks like a private key. Never paste it anywhere. HR only needs your public address.',
  whitespace: 'An address is one block of letters and digits, with no spaces.',
  charset: 'That is not a Solana address. Solana addresses use letters and digits, without 0, O, I or l.',
  length: 'A Solana address is 32 to 44 characters long. Check that you copied all of it.',
  mint: 'That is the $BATON mint, not a wallet. Paste the address of your own wallet.',
  system: 'That is the System Program, not a wallet. Paste the address of your own wallet.',
};
