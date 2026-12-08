//! Property tests on the pure rules (invariants 3, 4 and 5 of docs/architecture.md §4).
//! The model below recomputes windows in i128 so it cannot share an overflow bug
//! with the code under test.

use baton_pot::logic::{check_payable, payable_day_at, payout_window, PayRejection};
use proptest::prelude::*;

const DAY: i128 = 86_400;
const DELAY: i128 = 7_200;
const WINDOW: i128 = 86_400;
/// Year 2200, far beyond any realistic use.
const REALISTIC_MAX_DAY: u64 = 84_000;

fn model(day: u64, last_paid: u64, now: i64) -> Result<(), PayRejection> {
    if day <= last_paid {
        return Err(PayRejection::DayAlreadyPaid);
    }
    let open = (i128::from(day) + 1) * DAY + DELAY;
    let end = open + WINDOW;
    if end > i128::from(i64::MAX) {
        return Err(PayRejection::DayOutOfRange);
    }
    let now = i128::from(now);
    if now < open {
        Err(PayRejection::TooEarly)
    } else if now >= end {
        Err(PayRejection::TooLate)
    } else {
        Ok(())
    }
}

fn realistic_now() -> impl Strategy<Value = i64> {
    0i64..=((REALISTIC_MAX_DAY as i64 + 3) * 86_400)
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(20_000))]

    #[test]
    fn matches_i128_model_on_any_input(day in any::<u64>(), last in any::<u64>(), now in any::<i64>()) {
        prop_assert_eq!(check_payable(day, last, now), model(day, last, now));
    }

    #[test]
    fn matches_i128_model_on_realistic_input(
        day in 0u64..REALISTIC_MAX_DAY,
        last in 0u64..REALISTIC_MAX_DAY,
        now in realistic_now(),
    ) {
        prop_assert_eq!(check_payable(day, last, now), model(day, last, now));
    }

    #[test]
    fn matches_i128_model_around_both_window_edges(
        day in 0u64..REALISTIC_MAX_DAY,
        last in 0u64..4,
        delta in -3i64..=3,
    ) {
        let (open, end) = payout_window(day).expect("realistic day");
        for now in [open + delta, end + delta] {
            prop_assert_eq!(check_payable(day, last, now), model(day, last, now));
        }
    }

    #[test]
    fn windows_never_overlap(d1 in 1u64..REALISTIC_MAX_DAY, gap in 1u64..400, now in realistic_now()) {
        let d2 = d1 + gap;
        let both = check_payable(d1, 0, now).is_ok() && check_payable(d2, 0, now).is_ok();
        prop_assert!(!both);
    }

    #[test]
    fn exactly_one_day_is_payable_once_windows_start(now in 93_600i64..((REALISTIC_MAX_DAY as i64) * 86_400)) {
        let day = payable_day_at(now).expect("a window is open");
        prop_assert!(day >= 1 || now < 2 * 86_400 + 7_200);
        let (open, end) = payout_window(day).expect("representable");
        prop_assert!(open <= now && now < end);
        prop_assert!(check_payable(day + 1, 0, now).is_err());
        if day >= 2 {
            prop_assert!(check_payable(day - 1, 0, now).is_err());
        }
    }

    #[test]
    fn never_pays_a_day_before_its_close_plus_two_hours(day in 1u64..REALISTIC_MAX_DAY, now in realistic_now()) {
        if check_payable(day, 0, now).is_ok() {
            prop_assert!(i128::from(now) >= (i128::from(day) + 1) * DAY + DELAY);
            prop_assert!(i128::from(now) < (i128::from(day) + 1) * DAY + DELAY + WINDOW);
        }
    }

    #[test]
    fn day_not_above_last_paid_is_always_rejected(last in any::<u64>(), back in any::<u64>(), now in any::<i64>()) {
        let day = last.saturating_sub(back);
        prop_assert_eq!(check_payable(day, last, now), Err(PayRejection::DayAlreadyPaid));
    }

    #[test]
    fn accepted_days_strictly_increase_and_never_repeat(
        attempts in prop::collection::vec((0u64..400, 0i64..(403 * 86_400)), 1..200)
    ) {
        let mut last_paid = 0u64;
        let mut paid: Vec<u64> = Vec::new();
        for (day, now) in attempts {
            if check_payable(day, last_paid, now).is_ok() {
                prop_assert!(day > last_paid);
                prop_assert!(!paid.contains(&day));
                paid.push(day);
                last_paid = day;
            }
        }
        prop_assert!(paid.windows(2).all(|pair| pair[0] < pair[1]));
    }
}
