import { describe, expect, test } from 'bun:test';
import { linkNote } from './game-panel';
import { rankText } from './game-views';

const WALLET = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const OTHER = '9pQrT2aBgAsUtg2CW87d97TXJSDpbD5jBkheTqA83TZR';

describe('rankText', () => {
  test('pushes a guest who leads to give an address', () => {
    expect(rankText({ kind: 'placed', placement: { rank: 1, saved: false } })).toBe('#1 today. Add your address to win the pot.');
  });

  test('tells a saved leader the pot is theirs for now', () => {
    expect(rankText({ kind: 'placed', placement: { rank: 1, saved: true } })).toBe('#1 today. The pot is yours for now.');
  });

  test('reads any other rank plainly', () => {
    expect(rankText({ kind: 'placed', placement: { rank: 4, saved: false } })).toBe('#4 today');
  });

  test('says when an earlier run still holds the rank', () => {
    expect(rankText({ kind: 'placed', placement: { rank: 2, saved: true, bestStands: true } })).toBe('Your best still ranks #2');
  });

  test('covers the waiting, failed and unfiled cases', () => {
    expect(rankText({ kind: 'pending' })).toBe('Ranking…');
    expect(rankText({ kind: 'failed' })).toBe('Rank unavailable');
    expect(rankText({ kind: 'placed', placement: { rank: null, saved: false } })).toBe('Not on the board');
  });
});

describe('linkNote', () => {
  test('says nothing when the address applies to today', () => {
    expect(linkNote('today', WALLET, WALLET)).toBeUndefined();
  });

  test('names the wallet today stays with when the new one waits for tomorrow', () => {
    expect(linkNote('tomorrow', OTHER, WALLET)).toBe('It counts from tomorrow. Today stays with 9pQr…3TZR.');
    expect(linkNote('tomorrow', null, WALLET)).toBe('It counts from tomorrow.');
  });

  test('tells a browser without signatures that the next runs count', () => {
    expect(linkNote('next-runs', WALLET, WALLET)).toBe('Your next runs go on the board.');
  });
});
