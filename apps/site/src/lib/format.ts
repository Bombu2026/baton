const ELLIPSIS = '…';

export function truncateKey(key: string, head = 4, tail = 4): string {
  if (key.length <= head + tail + 1) return key;
  return `${key.slice(0, head)}${ELLIPSIS}${key.slice(-tail)}`;
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// Truncates (never rounds up) so a displayed pot is never larger than the real one.
export function formatTokenAmount(raw: bigint, decimals: number, maxFractionDigits = 2): string {
  const sign = raw < 0n ? '-' : '';
  const absolute = raw < 0n ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = groupThousands((absolute / base).toString());
  const fraction = (absolute % base)
    .toString()
    .padStart(decimals, '0')
    .slice(0, maxFractionDigits)
    .replace(/0+$/, '');
  return fraction === '' ? `${sign}${whole}` : `${sign}${whole}.${fraction}`;
}

const scoreFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function formatScore(score: number): string {
  return scoreFormatter.format(score);
}

const WHOLE_TOKENS_FROM = 1000n;
const SMALL_POT_FRACTION_DIGITS = 2;

/** The pot as people read it: whole tokens from a thousand up, two decimals below. */
export function formatPotAmount(amount: { readonly raw: bigint; readonly decimals: number }): string {
  const whole = amount.raw / 10n ** BigInt(amount.decimals);
  return formatTokenAmount(amount.raw, amount.decimals, whole >= WHOLE_TOKENS_FROM ? 0 : SMALL_POT_FRACTION_DIGITS);
}
