//! Invariants 3, 4 and 5 of docs/architecture.md §4: one payment per day,
//! increasing days, and the payout window checked to the second.

use baton_pot::{constants::*, error::PotError};
use baton_pot_tests_svm::*;

const POT: u64 = 9_000_000;
const LATE_DONATION: u64 = 1_000;

// Invariant 3: a day pays at most once, paid days strictly increase.

#[test]
fn inv03_a_day_pays_only_once() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    env.pay(DAY, &winner_account).expect("first payment");
    env.donate("late-donor", LATE_DONATION).unwrap();

    let second = env.pay(DAY, &winner_account);
    assert_pot_error(&second, PotError::DayAlreadyPaid);
    assert_eq!(env.balance(&winner_account), POT);
    assert_eq!(env.balance(&POT_ATA_ADDRESS), LATE_DONATION);
    assert_eq!(env.last_paid_day(), DAY);
}

#[test]
fn inv03_earlier_or_equal_days_are_rejected_once_a_day_is_paid() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    env.pay(DAY, &winner_account).unwrap();
    env.donate("late-donor", LATE_DONATION).unwrap();
    env.set_time(window(DAY + 1).0);

    for past_day in [DAY, DAY - 1, 0] {
        assert_pot_error(
            &env.pay(past_day, &winner_account),
            PotError::DayAlreadyPaid,
        );
    }
    env.pay(DAY + 1, &winner_account).expect("next day pays");
    assert_eq!(env.last_paid_day(), DAY + 1);
    assert_eq!(env.balance(&winner_account), POT + LATE_DONATION);
}

// Invariant 4: no payment before C + 2 h, no payment of a future day.

#[test]
fn inv04_rejected_one_second_before_open_then_paid_at_open() {
    let (mut env, winner_account) = Env::ready(POT);
    let (open, _) = window(DAY);
    env.set_time(open - 1);
    assert_pot_error(&env.pay(DAY, &winner_account), PotError::TooEarly);
    assert_eq!(env.balance(&POT_ATA_ADDRESS), POT);

    env.set_time(open);
    env.pay(DAY, &winner_account)
        .expect("paid at the first second");
    assert_eq!(env.balance(&winner_account), POT);
}

#[test]
fn inv04_current_day_cannot_pay_before_its_close() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(DAY as i64 * 86_400 + 43_200);
    assert_pot_error(&env.pay(DAY, &winner_account), PotError::TooEarly);
    env.set_time(window(DAY).0 - 7_200);
    assert_pot_error(&env.pay(DAY, &winner_account), PotError::TooEarly);
    assert_eq!(env.last_paid_day(), 0);
}

#[test]
fn inv04_future_day_is_rejected() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    for future_day in [DAY + 1, DAY + 2, DAY + 365] {
        assert_pot_error(&env.pay(future_day, &winner_account), PotError::TooEarly);
    }
    assert_pot_error(&env.pay(u64::MAX, &winner_account), PotError::DayOutOfRange);
    assert_eq!(env.balance(&POT_ATA_ADDRESS), POT);
    assert_eq!(env.last_paid_day(), 0);
}

// Invariant 5: windows are disjoint; after C + 26 h the pot stays for the next day.

#[test]
fn inv05_paid_at_the_last_second_of_the_window() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).1 - 1);
    env.pay(DAY, &winner_account)
        .expect("paid at the last second");
    assert_eq!(env.balance(&winner_account), POT);
}

#[test]
fn inv05_rejected_at_window_end_and_the_pot_rolls_over() {
    let (mut env, winner_account) = Env::ready(POT);
    let (_, end) = window(DAY);
    env.set_time(end);
    assert_pot_error(&env.pay(DAY, &winner_account), PotError::TooLate);
    assert_eq!(env.balance(&POT_ATA_ADDRESS), POT);
    assert_eq!(env.last_paid_day(), 0);

    assert_eq!(
        window(DAY + 1).0,
        end,
        "next window opens exactly when this one closes"
    );
    env.donate("next-day-donor", LATE_DONATION).unwrap();
    env.pay(DAY + 1, &winner_account)
        .expect("next day takes everything");
    assert_eq!(env.balance(&winner_account), POT + LATE_DONATION);
}
