//! Pure rules of the pot: day windows, day ordering and key rotation.
//! No Solana dependency.
//!
//! Day `d` counts UTC days since 1970-01-01. Its closing time is
//! `C(d) = (d + 1) * 86_400`. Day `d` is payable when
//! `C(d) + 2 h <= now < C(d) + 26 h` and `d` is greater than the last paid day.
//!
//! A rotation installs a new result key. The new key is never the null key,
//! never the cold key and never the current key.

pub const SECONDS_PER_DAY: i64 = 86_400;
pub const PAYOUT_DELAY_SECONDS: i64 = 2 * 3_600;
pub const PAYOUT_WINDOW_SECONDS: i64 = 24 * 3_600;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PayRejection {
    DayAlreadyPaid,
    DayOutOfRange,
    TooEarly,
    TooLate,
}

pub fn closing_time(day: u64) -> Option<i64> {
    let next_day = i64::try_from(day).ok()?.checked_add(1)?;
    next_day.checked_mul(SECONDS_PER_DAY)
}

/// Half-open interval `[open, end)` in Unix seconds.
pub fn payout_window(day: u64) -> Option<(i64, i64)> {
    let open = closing_time(day)?.checked_add(PAYOUT_DELAY_SECONDS)?;
    let end = open.checked_add(PAYOUT_WINDOW_SECONDS)?;
    Some((open, end))
}

pub fn check_payable(day: u64, last_paid_day: u64, now: i64) -> Result<(), PayRejection> {
    if day <= last_paid_day {
        return Err(PayRejection::DayAlreadyPaid);
    }
    let (open, end) = payout_window(day).ok_or(PayRejection::DayOutOfRange)?;
    if now < open {
        return Err(PayRejection::TooEarly);
    }
    if now >= end {
        return Err(PayRejection::TooLate);
    }
    Ok(())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RotateRejection {
    NullKey,
    ColdKey,
    Unchanged,
}

const NULL_KEY: [u8; 32] = [0; 32];

pub fn check_rotation(
    new_key: &[u8; 32],
    current_key: &[u8; 32],
    cold_key: &[u8; 32],
) -> Result<(), RotateRejection> {
    if new_key == &NULL_KEY {
        return Err(RotateRejection::NullKey);
    }
    if new_key == cold_key {
        return Err(RotateRejection::ColdKey);
    }
    if new_key == current_key {
        return Err(RotateRejection::Unchanged);
    }
    Ok(())
}

/// The only day whose payout window contains `now`, if any.
pub fn payable_day_at(now: i64) -> Option<u64> {
    let since_first_open = now.checked_sub(PAYOUT_DELAY_SECONDS + SECONDS_PER_DAY)?;
    if since_first_open < 0 {
        return None;
    }
    let day = u64::try_from(since_first_open / PAYOUT_WINDOW_SECONDS).ok()?;
    let (open, end) = payout_window(day)?;
    (open <= now && now < end).then_some(day)
}

#[cfg(test)]
mod tests {
    use super::*;

    const DAY_2026_12_07: u64 = 20_794;

    #[test]
    fn day_index_of_2026_12_07_matches_unix_time() {
        // 2026-12-07T00:00:00Z = 1_796_601_600
        assert_eq!(DAY_2026_12_07 as i64 * SECONDS_PER_DAY, 1_796_601_600);
    }

    #[test]
    fn closing_time_is_next_midnight_utc() {
        assert_eq!(closing_time(0), Some(86_400));
        assert_eq!(closing_time(DAY_2026_12_07), Some(1_796_688_000));
    }

    #[test]
    fn closing_time_overflows_to_none() {
        assert_eq!(closing_time(u64::MAX), None);
        assert_eq!(closing_time(i64::MAX as u64), None);
    }

    #[test]
    fn payout_window_opens_two_hours_after_close_and_lasts_a_day() {
        let close = closing_time(DAY_2026_12_07).unwrap();
        assert_eq!(
            payout_window(DAY_2026_12_07),
            Some((close + 7_200, close + 7_200 + 86_400))
        );
    }

    #[test]
    fn payable_exactly_at_window_open() {
        let (open, _) = payout_window(DAY_2026_12_07).unwrap();
        assert_eq!(check_payable(DAY_2026_12_07, 0, open), Ok(()));
    }

    #[test]
    fn rejected_one_second_before_window_open() {
        let (open, _) = payout_window(DAY_2026_12_07).unwrap();
        assert_eq!(
            check_payable(DAY_2026_12_07, 0, open - 1),
            Err(PayRejection::TooEarly)
        );
    }

    #[test]
    fn payable_one_second_before_window_end() {
        let (_, end) = payout_window(DAY_2026_12_07).unwrap();
        assert_eq!(check_payable(DAY_2026_12_07, 0, end - 1), Ok(()));
    }

    #[test]
    fn rejected_exactly_at_window_end() {
        let (_, end) = payout_window(DAY_2026_12_07).unwrap();
        assert_eq!(
            check_payable(DAY_2026_12_07, 0, end),
            Err(PayRejection::TooLate)
        );
    }

    #[test]
    fn future_day_is_too_early() {
        let (open, _) = payout_window(DAY_2026_12_07).unwrap();
        assert_eq!(
            check_payable(DAY_2026_12_07 + 1, 0, open),
            Err(PayRejection::TooEarly)
        );
    }

    #[test]
    fn current_day_is_too_early_before_its_close() {
        let midday = DAY_2026_12_07 as i64 * SECONDS_PER_DAY + 43_200;
        assert_eq!(
            check_payable(DAY_2026_12_07, 0, midday),
            Err(PayRejection::TooEarly)
        );
    }

    #[test]
    fn same_day_cannot_pay_twice() {
        let (open, _) = payout_window(DAY_2026_12_07).unwrap();
        assert_eq!(
            check_payable(DAY_2026_12_07, DAY_2026_12_07, open),
            Err(PayRejection::DayAlreadyPaid)
        );
    }

    #[test]
    fn past_day_is_rejected_after_a_later_day_was_paid() {
        let (open, _) = payout_window(DAY_2026_12_07).unwrap();
        assert_eq!(
            check_payable(DAY_2026_12_07, DAY_2026_12_07 + 1, open),
            Err(PayRejection::DayAlreadyPaid)
        );
    }

    #[test]
    fn day_zero_is_never_payable_since_state_starts_at_zero() {
        let (open, _) = payout_window(0).unwrap();
        assert_eq!(check_payable(0, 0, open), Err(PayRejection::DayAlreadyPaid));
    }

    #[test]
    fn huge_day_is_out_of_range() {
        assert_eq!(
            check_payable(u64::MAX, 0, i64::MAX),
            Err(PayRejection::DayOutOfRange)
        );
    }

    #[test]
    fn negative_clock_is_too_early() {
        assert_eq!(check_payable(1, 0, -1), Err(PayRejection::TooEarly));
        assert_eq!(check_payable(1, 0, i64::MIN), Err(PayRejection::TooEarly));
    }

    #[test]
    fn payable_day_at_returns_the_only_open_window() {
        let (open, end) = payout_window(DAY_2026_12_07).unwrap();
        assert_eq!(payable_day_at(open), Some(DAY_2026_12_07));
        assert_eq!(payable_day_at(end - 1), Some(DAY_2026_12_07));
        assert_eq!(payable_day_at(end), Some(DAY_2026_12_07 + 1));
        assert_eq!(payable_day_at(open - 1), Some(DAY_2026_12_07 - 1));
    }

    #[test]
    fn payable_day_at_is_none_before_the_first_window() {
        let (open_day_zero, _) = payout_window(0).unwrap();
        assert_eq!(payable_day_at(open_day_zero - 1), None);
        assert_eq!(payable_day_at(open_day_zero), Some(0));
        assert_eq!(payable_day_at(i64::MIN), None);
    }

    #[test]
    fn no_day_is_payable_at_max_clock() {
        assert_eq!(payable_day_at(i64::MAX), None);
    }

    const CURRENT: [u8; 32] = [1; 32];
    const COLD: [u8; 32] = [2; 32];

    #[test]
    fn rotation_accepts_a_fresh_key() {
        assert_eq!(check_rotation(&[3; 32], &CURRENT, &COLD), Ok(()));
    }

    #[test]
    fn rotation_rejects_the_null_key() {
        assert_eq!(
            check_rotation(&[0; 32], &CURRENT, &COLD),
            Err(RotateRejection::NullKey)
        );
    }

    #[test]
    fn rotation_rejects_the_cold_key_so_it_can_never_pay() {
        assert_eq!(
            check_rotation(&COLD, &CURRENT, &COLD),
            Err(RotateRejection::ColdKey)
        );
    }

    #[test]
    fn rotation_rejects_an_unchanged_key() {
        assert_eq!(
            check_rotation(&CURRENT, &CURRENT, &COLD),
            Err(RotateRejection::Unchanged)
        );
    }
}
