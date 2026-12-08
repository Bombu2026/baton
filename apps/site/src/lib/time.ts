const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const pad2 = (value: number): string => value.toString().padStart(2, '0');

function dayToMs(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1);
}

export function utcDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function msUntilNextUtcMidnight(nowMs: number): number {
  return DAY_MS - (((nowMs % DAY_MS) + DAY_MS) % DAY_MS);
}

export function formatHms(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

export function formatDayLabel(day: string): string {
  const date = new Date(dayToMs(day));
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function addDays(day: string, delta: number): string {
  return utcDay(dayToMs(day) + delta * DAY_MS);
}

/** Engine day number of a `YYYY-MM-DD` UTC day: whole days since 1970-01-01. */
export function dayNumber(day: string): number {
  const ms = dayToMs(day);
  if (!Number.isFinite(ms) || ms < 0) throw new RangeError(`dayNumber: "${day}" is not a UTC day on or after 1970-01-01`);
  return Math.floor(ms / DAY_MS);
}

export function dayFromNumber(day: number): string {
  if (!Number.isSafeInteger(day) || day < 0) throw new RangeError(`dayFromNumber: ${day} is not a non-negative integer`);
  return utcDay(day * DAY_MS);
}
