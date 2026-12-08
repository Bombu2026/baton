/** The site stops taking daily runs at this UTC time, to leave room for the Arweave block before 00:00. */
export const DAILY_CUTOFF_UTC = '23:45';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const MINUTES_PER_HOUR = 60;
const CUTOFF_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

function cutoffMinutes(cutoff: string): number {
  const match = CUTOFF_PATTERN.exec(cutoff);
  if (match === null) throw new RangeError(`cutoff "${cutoff}" is not an HH:MM time of day`);
  return Number(match[1]) * MINUTES_PER_HOUR + Number(match[2]);
}

/** The instant a day stops taking runs: `cutoff` UTC on that day, 23:45 by default. */
export function dailyCutoffMs(day: number, cutoff: string = DAILY_CUTOFF_UTC): number {
  return day * DAY_MS + cutoffMinutes(cutoff) * MINUTE_MS;
}

/** True while a run of `day` may still be filed: from 00:00 UTC that day until just before the cutoff. */
export function acceptsDailyRun(day: number, nowMs: number, cutoff: string = DAILY_CUTOFF_UTC): boolean {
  return nowMs >= day * DAY_MS && nowMs < dailyCutoffMs(day, cutoff);
}

/** True while today's daily shift is open, today being the UTC day of `nowMs`. */
export function dailyOpen(nowMs: number, cutoff: string = DAILY_CUTOFF_UTC): boolean {
  return acceptsDailyRun(Math.floor(nowMs / DAY_MS), nowMs, cutoff);
}
