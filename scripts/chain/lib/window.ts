import abi from "../../../programs/baton_pot/abi.json";

// The time rules of baton_pot, from abi.json (`time`), as logic.rs applies them to the
// cluster Clock. Day d closes at C(d) = (d + 1) * 86 400 and pays in [C + 2 h, C + 26 h).
export const SECONDS_PER_DAY = BigInt(abi.time.secondsPerDay);
export const PAYOUT_DELAY_SECONDS = BigInt(abi.time.payoutDelaySeconds);
export const PAYOUT_WINDOW_SECONDS = BigInt(abi.time.payoutWindowSeconds);

export type WindowPosition = "too-early" | "open" | "too-late";

export const closingTime = (day: bigint): bigint => (day + 1n) * SECONDS_PER_DAY;

export function payoutWindow(day: bigint): { readonly open: bigint; readonly end: bigint } {
  const open = closingTime(day) + PAYOUT_DELAY_SECONDS;
  return { open, end: open + PAYOUT_WINDOW_SECONDS };
}

export function windowPosition(day: bigint, now: bigint): WindowPosition {
  const { open, end } = payoutWindow(day);
  if (now < open) return "too-early";
  return now < end ? "open" : "too-late";
}

// The one day whose payout window holds `now` (logic.rs `payable_day_at`).
export function payableDayAt(now: bigint): bigint | null {
  const sinceFirstOpen = now - PAYOUT_DELAY_SECONDS - SECONDS_PER_DAY;
  return sinceFirstOpen < 0n ? null : sinceFirstOpen / PAYOUT_WINDOW_SECONDS;
}

// The last day whose closing time has passed.
export function closedDayAt(now: bigint): bigint | null {
  return now < SECONDS_PER_DAY ? null : now / SECONDS_PER_DAY - 1n;
}

export const unixNow = (): bigint => BigInt(Math.floor(Date.now() / 1000));
