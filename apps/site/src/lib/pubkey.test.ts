import { describe, expect, test } from 'bun:test';
import { checkPubkey } from './pubkey';
import { BATON_MINT } from '../config';

const VALID = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

describe('checkPubkey', () => {
  test('accepts a 44-character base58 address and trims spaces', () => {
    expect(checkPubkey(`  ${VALID}\n`)).toEqual({ ok: true, value: VALID });
  });

  test('refuses the all-ones System Program address, which no player owns', () => {
    expect(checkPubkey('11111111111111111111111111111111')).toEqual({ ok: false, problem: 'system' });
  });

  test('rejects an empty input', () => {
    expect(checkPubkey('   ')).toEqual({ ok: false, problem: 'empty' });
  });

  test('flags a 12-word seed phrase', () => {
    const phrase = 'one two three four five six seven eight nine ten eleven twelve';
    expect(checkPubkey(phrase)).toEqual({ ok: false, problem: 'seed-phrase' });
  });

  test('rejects inner whitespace that is not a seed phrase', () => {
    expect(checkPubkey('7xKX tg2C')).toEqual({ ok: false, problem: 'whitespace' });
  });

  test('rejects characters outside base58 such as 0, O, I and l', () => {
    expect(checkPubkey('0x52908400098527886E0F7030069857D2E4169EE7')).toEqual({ ok: false, problem: 'charset' });
    expect(checkPubkey(`${VALID.slice(0, 40)}OIl0`)).toEqual({ ok: false, problem: 'charset' });
  });

  test('rejects lengths outside 32 to 44', () => {
    expect(checkPubkey('1'.repeat(31))).toEqual({ ok: false, problem: 'length' });
    expect(checkPubkey('1'.repeat(45))).toEqual({ ok: false, problem: 'length' });
  });

  test('flags something shaped like a base58 secret key', () => {
    expect(checkPubkey('2'.repeat(88))).toEqual({ ok: false, problem: 'secret-key' });
  });

  test('flags a JSON byte array secret key', () => {
    expect(checkPubkey('[12,34,56,78]')).toEqual({ ok: false, problem: 'secret-key' });
  });

  test('refuses the $BATON mint itself', () => {
    expect(checkPubkey(BATON_MINT)).toEqual({ ok: false, problem: 'mint' });
  });
});
