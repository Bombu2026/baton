import { describe, expect, test } from 'bun:test';
import { addDays, dayFromNumber, dayNumber, formatDayLabel, formatHms, msUntilNextUtcMidnight, utcDay } from './time';

const AT_2026_12_07_18_47_27 = Date.UTC(2026, 11, 7, 18, 47, 27);

describe('utcDay', () => {
  test('returns the UTC calendar day', () => {
    expect(utcDay(AT_2026_12_07_18_47_27)).toBe('2026-12-07');
  });
});

describe('msUntilNextUtcMidnight', () => {
  test('counts down to 00:00 UTC', () => {
    expect(msUntilNextUtcMidnight(AT_2026_12_07_18_47_27)).toBe((5 * 3600 + 12 * 60 + 33) * 1000);
  });

  test('returns a full day exactly at midnight', () => {
    expect(msUntilNextUtcMidnight(Date.UTC(2026, 11, 8))).toBe(86_400_000);
  });
});

describe('formatHms', () => {
  test('pads hours, minutes and seconds', () => {
    expect(formatHms((5 * 3600 + 12 * 60 + 33) * 1000 + 999)).toBe('05:12:33');
  });

  test('never goes negative', () => {
    expect(formatHms(-1000)).toBe('00:00:00');
  });
});

describe('formatDayLabel', () => {
  test('reads as weekday, day, month and year', () => {
    expect(formatDayLabel('2026-12-07')).toBe('Mon 7 Dec 2026');
  });
});

describe('addDays', () => {
  test('crosses month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
  });
});

describe('dayNumber', () => {
  test('counts whole UTC days since 1970-01-01', () => {
    expect(dayNumber('1970-01-01')).toBe(0);
    expect(dayNumber('2026-12-07')).toBe(20_794);
  });

  test('round-trips with dayFromNumber', () => {
    expect(dayFromNumber(dayNumber('2027-01-01'))).toBe('2027-01-01');
  });

  test('refuses days before the epoch or that are not whole', () => {
    expect(() => dayNumber('1969-12-31')).toThrow(RangeError);
    expect(() => dayFromNumber(-1)).toThrow(RangeError);
    expect(() => dayFromNumber(1.5)).toThrow(RangeError);
  });
});
