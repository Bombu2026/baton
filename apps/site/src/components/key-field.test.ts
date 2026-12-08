import { describe, expect, test } from 'bun:test';
import { checkKey } from './key-field';

const VALID = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

describe('checkKey', () => {
  test('accepts a wallet address and trims it', () => {
    expect(checkKey(` ${VALID} `)).toEqual({ ok: true, value: VALID });
  });

  test('refuses the all-ones System Program address', () => {
    expect(checkKey('11111111111111111111111111111111').ok).toBe(false);
  });

  test('refuses a pasted seed phrase before anything else', () => {
    const check = checkKey('abandon ability able about above absent absorb abstract absurd abuse access accident');

    expect(check).toEqual({ ok: false, message: expect.stringContaining('seed phrase') });
  });

  test('refuses a base58 string that is not a usable key', () => {
    expect(checkKey('zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz').ok).toBe(false);
  });
});
