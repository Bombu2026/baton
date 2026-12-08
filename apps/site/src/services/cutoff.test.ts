import { describe, expect, test } from 'bun:test';
import { base58Encode, parsePubkey, sha256, utf8 } from '@baton/engine';
import { acceptsDailyRun, DAILY_CUTOFF_UTC, dailyCutoffMs, dailyOpen } from './cutoff';
import { PRACTICE_PLAYER, TEST_MODE_PLAYER } from './practice';
import { DAY } from './test-support';

const at = (hours: number, minutes: number, ms = 0, day = DAY): number => day * 86_400_000 + (hours * 60 + minutes) * 60_000 + ms;

describe('daily cutoff', () => {
  test('is the 23:45 UTC the rules announce', () => {
    expect(DAILY_CUTOFF_UTC).toBe('23:45');
    expect(dailyCutoffMs(DAY)).toBe(at(23, 45));
  });

  test('accepts a run of the day from 00:00 until just before 23:45 UTC', () => {
    expect(acceptsDailyRun(DAY, at(0, 0))).toBe(true);
    expect(acceptsDailyRun(DAY, at(12, 0))).toBe(true);
    expect(acceptsDailyRun(DAY, at(23, 44, 59_999))).toBe(true);
  });

  test('refuses it from 23:45 UTC, the next day, and before the day starts', () => {
    expect(acceptsDailyRun(DAY, at(23, 45))).toBe(false);
    expect(acceptsDailyRun(DAY, at(23, 59, 59_999))).toBe(false);
    expect(acceptsDailyRun(DAY, at(0, 5, 0, DAY + 1))).toBe(false);
    expect(acceptsDailyRun(DAY, at(23, 0, 0, DAY - 1))).toBe(false);
  });

  test('reads the day from the time when asked about now', () => {
    expect(dailyOpen(at(9, 30))).toBe(true);
    expect(dailyOpen(at(23, 50))).toBe(false);
  });

  test('takes another cutoff and refuses a malformed one', () => {
    expect(acceptsDailyRun(DAY, at(22, 0), '22:00')).toBe(false);
    expect(acceptsDailyRun(DAY, at(21, 59), '22:00')).toBe(true);
    for (const cutoff of ['24:00', '9:30', '23:60', '']) expect(() => acceptsDailyRun(DAY, at(1, 0), cutoff)).toThrow(RangeError);
  });
});

describe('practice player', () => {
  test("stands in for the test key, which is a weak point of the curve no wallet can spend from", () => {
    const weak = parsePubkey(TEST_MODE_PLAYER);
    expect(!weak.ok && weak.error).toBe('low-order');
    expect(parsePubkey(PRACTICE_PLAYER).ok).toBe(true);
  });

  test('comes from a public label, so nobody holds its secret key', () => {
    let derived = '';
    for (let i = 0; derived === ''; i++) {
      const key = base58Encode(sha256(utf8(`baton/practice-player/v1/${i}`)));
      if (parsePubkey(key).ok) derived = key;
    }
    expect(PRACTICE_PLAYER).toBe(derived);
  });
});
