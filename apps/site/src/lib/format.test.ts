import { describe, expect, test } from 'bun:test';
import { formatPotAmount, formatScore, formatTokenAmount, truncateKey } from './format';

describe('truncateKey', () => {
  test('keeps four characters on each side', () => {
    expect(truncateKey('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU')).toBe('7xKX…gAsU');
  });

  test('leaves a short string untouched', () => {
    expect(truncateKey('abcdefghi')).toBe('abcdefghi');
  });
});

describe('formatTokenAmount', () => {
  test('groups thousands and trims trailing zeros', () => {
    expect(formatTokenAmount(1_250_000_500_000n, 6)).toBe('1,250,000.5');
  });

  test('truncates past the requested fraction digits', () => {
    expect(formatTokenAmount(1_999_999n, 6, 2)).toBe('1.99');
  });

  test('prints whole numbers without a decimal point', () => {
    expect(formatTokenAmount(42_000_000n, 6)).toBe('42');
  });

  test('handles zero', () => {
    expect(formatTokenAmount(0n, 6)).toBe('0');
  });

  test('handles amounts below one token', () => {
    expect(formatTokenAmount(50_000n, 6)).toBe('0.05');
  });
});

describe('formatScore', () => {
  test('uses comma grouping', () => {
    expect(formatScore(2400)).toBe('2,400');
  });
});

describe('formatPotAmount', () => {
  test('drops the fraction from a thousand tokens up', () => {
    expect(formatPotAmount({ raw: 1_250_000_999_999n, decimals: 6 })).toBe('1,250,000');
  });

  test('keeps two decimals below a thousand tokens', () => {
    expect(formatPotAmount({ raw: 999_990_000n, decimals: 6 })).toBe('999.99');
  });

  test('prints an empty pot as zero', () => {
    expect(formatPotAmount({ raw: 0n, decimals: 6 })).toBe('0');
  });
});
