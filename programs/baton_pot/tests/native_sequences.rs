//! Task 4.6 of docs/plan.md: random sequences of donations, clock jumps,
//! payments, rotations and repeated `init`, run through the real processors.
//!
//! The harness models Token-2022: a donation adds to the pot, and a successful
//! `pay` moves the amount the program returned. The program itself only ever
//! writes `State`, which every step checks byte for byte. After each step the
//! invariants 1, 2, 3, 6, 8 and 12 of docs/plan.md must hold.
//!
//! `PROPTEST_CASES=200000 cargo test --release --test native_sequences` runs a
//! long session.

mod common;

use baton_pot::logic::{check_payable, payable_day_at};
use common::*;
use proptest::{prelude::*, test_runner::TestCaseError};

const START: i64 = DAY as i64 * 86_400 + 43_200;
const WINNERS: usize = 3;
const DEFAULT_CASES: u32 = 1_000;

#[derive(Clone, Debug)]
enum Who {
    Current,
    Previous,
    Initial,
    Cold,
    Attacker,
}

#[derive(Clone, Debug)]
enum DayPick {
    PayableNow,
    Offset(i8),
    LastPaid,
    Any(u64),
}

#[derive(Clone, Debug)]
enum Destination {
    Winner(usize),
    PotTokenAccount,
    HeldByPot,
    Wallet,
}

#[derive(Clone, Debug)]
enum CoSigner {
    NewKey,
    NewKeyUnsigned,
    Other,
}

#[derive(Clone, Debug)]
enum NewKey {
    Fresh,
    Current,
    Previous,
    Cold,
    Null,
}

#[derive(Clone, Debug)]
enum Step {
    Donate(u64),
    Wait(i64),
    Pay {
        day: DayPick,
        signer: Who,
        signs: bool,
        destination: Destination,
    },
    Rotate {
        signer: Who,
        signs: bool,
        new_key: NewKey,
        co_signer: CoSigner,
    },
    InitAgain,
}

#[derive(Debug, PartialEq)]
enum Effect {
    Donated,
    Waited,
    Paid(u64),
    Rotated,
    Rejected(ProgramError),
}

struct World {
    now: i64,
    state: Vec<u8>,
    pot_balance: u64,
    winner_balances: [u64; WINNERS],
    donated: u128,
    installed_keys: Vec<Address>,
    paid_days: Vec<u64>,
}

fn winner_wallet(index: usize) -> Address {
    label(&format!("winner-{index}"))
}

fn winner_token_account(index: usize) -> Spec {
    Spec::new(label(&format!("winner-ata-{index}")), TOKEN_2022_PROGRAM_ID)
        .writable()
        .data(token_account(&MINT, &winner_wallet(index), 0))
}

impl World {
    fn new() -> Self {
        World {
            now: START,
            state: state_data(0, &INITIAL_RESULT_KEY),
            pot_balance: 0,
            winner_balances: [0; WINNERS],
            donated: 0,
            installed_keys: vec![INITIAL_RESULT_KEY],
            paid_days: Vec::new(),
        }
    }

    fn current(&self) -> PotState {
        state::decode(&self.state).expect("State stays well formed")
    }

    fn key_of(&self, who: &Who) -> Address {
        match who {
            Who::Current => Address::new_from_array(self.current().result_key),
            Who::Previous => self
                .installed_keys
                .iter()
                .rev()
                .nth(1)
                .cloned()
                .unwrap_or(INITIAL_RESULT_KEY),
            Who::Initial => INITIAL_RESULT_KEY,
            Who::Cold => COLD_KEY,
            Who::Attacker => label("attacker"),
        }
    }

    fn day_of(&self, pick: &DayPick) -> u64 {
        let payable_now = payable_day_at(self.now).unwrap_or(0);
        match pick {
            DayPick::PayableNow => payable_now,
            DayPick::Offset(offset) => payable_now.saturating_add_signed(i64::from(*offset)),
            DayPick::LastPaid => self.current().last_paid_day,
            DayPick::Any(day) => *day,
        }
    }

    fn new_key_of(&self, pick: &NewKey) -> Address {
        match pick {
            NewKey::Fresh => label(&format!("result-key-{}", self.installed_keys.len())),
            NewKey::Current => self.key_of(&Who::Current),
            NewKey::Previous => self.key_of(&Who::Previous),
            NewKey::Cold => COLD_KEY,
            NewKey::Null => SYSTEM_PROGRAM_ID,
        }
    }

    fn signer_spec(key: Address, signs: bool) -> Spec {
        Spec {
            signer: signs,
            ..Spec::new(key, SYSTEM_PROGRAM_ID)
        }
    }

    fn apply(&mut self, step: &Step) -> Result<Effect, TestCaseError> {
        let before = self.current();
        let effect = match step {
            Step::Donate(amount) => {
                self.pot_balance += amount;
                self.donated += u128::from(*amount);
                Effect::Donated
            }
            Step::Wait(seconds) => {
                self.now += seconds;
                Effect::Waited
            }
            Step::Pay {
                day,
                signer,
                signs,
                destination,
            } => self.pay(self.day_of(day), self.key_of(signer), *signs, destination)?,
            Step::Rotate {
                signer,
                signs,
                new_key,
                co_signer,
            } => self.rotate(
                self.key_of(signer),
                *signs,
                self.new_key_of(new_key),
                co_signer,
            )?,
            Step::InitAgain => self.init_again()?,
        };
        self.check_invariants(&before)?;
        Ok(effect)
    }

    fn pay(
        &mut self,
        day: u64,
        signer: Address,
        signs: bool,
        destination: &Destination,
    ) -> Result<Effect, TestCaseError> {
        let base = pay_specs_with(&signer, self.state.clone(), self.pot_balance);
        let signer_spec = World::signer_spec(signer.clone(), signs);
        let mut layout: Vec<usize> = (0..base.len()).collect();
        let specs = match destination {
            Destination::Winner(index) => with(
                &with(&base, 0, signer_spec),
                DESTINATION_INDEX,
                winner_token_account(*index),
            ),
            Destination::PotTokenAccount => {
                layout[DESTINATION_INDEX] = 3;
                with(&base, 0, signer_spec)
            }
            Destination::HeldByPot => with(
                &with(&base, 0, signer_spec),
                DESTINATION_INDEX,
                Spec::new(label("pot-second-account"), TOKEN_2022_PROGRAM_ID)
                    .writable()
                    .data(token_account(&MINT, &POT_ADDRESS, 0)),
            ),
            Destination::Wallet => with(
                &with(&base, 0, signer_spec),
                DESTINATION_INDEX,
                Spec::new(label("wallet"), SYSTEM_PROGRAM_ID).writable(),
            ),
        };
        let before = self.current();
        let now = self.now;
        let outcome = run_layout(&specs, &layout, |accounts| {
            pay::process(accounts, day, MEMO, now)
        });
        check_only_state_may_change(&specs, &outcome.accounts)?;
        let after = outcome.state();
        match outcome.result {
            Ok(amount) => {
                // Invariant 6: the whole balance, nothing else.
                prop_assert_eq!(amount, self.pot_balance);
                prop_assert!(amount > 0);
                // Invariant 2 and 12: the current key signed, never the cold key.
                prop_assert!(signs);
                prop_assert_eq!(signer.as_array(), &before.result_key);
                prop_assert_ne!(&signer, &COLD_KEY);
                // Invariants 3 and 4.
                prop_assert!(day > before.last_paid_day);
                prop_assert_eq!(check_payable(day, before.last_paid_day, now), Ok(()));
                prop_assert_eq!(after, before.with_paid_day(day));
                let Destination::Winner(index) = destination else {
                    return Err(TestCaseError::fail(
                        "paid a destination that is not a winner",
                    ));
                };
                self.winner_balances[*index] += amount;
                self.pot_balance = 0;
                self.paid_days.push(day);
                self.state = outcome.accounts[STATE_INDEX].data.clone();
                Ok(Effect::Paid(amount))
            }
            Err(error) => {
                prop_assert_eq!(after, before);
                Ok(Effect::Rejected(error))
            }
        }
    }

    fn rotate(
        &mut self,
        signer: Address,
        signs: bool,
        new_key: Address,
        co_signer: &CoSigner,
    ) -> Result<Effect, TestCaseError> {
        let co_signer_spec = match co_signer {
            CoSigner::NewKey => World::signer_spec(new_key.clone(), true),
            CoSigner::NewKeyUnsigned => World::signer_spec(new_key.clone(), false),
            CoSigner::Other => World::signer_spec(label("not-the-new-key"), true),
        };
        let specs = with(
            &with(
                &rotate_specs(self.state.clone(), &new_key),
                0,
                World::signer_spec(signer.clone(), signs),
            ),
            NEW_KEY_INDEX,
            co_signer_spec.clone(),
        );
        let outcome = rotate_to(&specs, &new_key);
        check_only_state_may_change(&specs, &outcome.accounts)?;
        let before = self.current();
        let after = outcome.state();
        match outcome.result {
            Ok(()) => {
                // Invariant 12: only the signing cold key rotates, never to itself.
                prop_assert_eq!(&signer, &COLD_KEY);
                prop_assert!(signs);
                // The new key proved it is held: it co-signed.
                prop_assert_eq!(&co_signer_spec.address, &new_key);
                prop_assert!(co_signer_spec.signer);
                prop_assert_ne!(&new_key, &COLD_KEY);
                prop_assert_ne!(&new_key, &SYSTEM_PROGRAM_ID);
                prop_assert_ne!(new_key.as_array(), &before.result_key);
                prop_assert_eq!(after, before.with_result_key(*new_key.as_array()));
                self.installed_keys.push(new_key);
                self.state = outcome.accounts[STATE_INDEX].data.clone();
                Ok(Effect::Rotated)
            }
            Err(error) => {
                prop_assert_eq!(after, before);
                Ok(Effect::Rejected(error))
            }
        }
    }

    fn init_again(&mut self) -> Result<Effect, TestCaseError> {
        let specs = with(&init_specs(), STATE_INDEX, state_spec(self.state.clone()));
        let outcome = run(&specs, |accounts| init::process(accounts, 953_520));
        prop_assert_eq!(&outcome.result, &err(PotError::AlreadyInitialized));
        prop_assert_eq!(&specs[..], &outcome.accounts[..]);
        Ok(Effect::Rejected(ProgramError::Custom(
            PotError::AlreadyInitialized as u32,
        )))
    }

    fn check_invariants(&self, before: &PotState) -> Result<(), TestCaseError> {
        let now = self.current();
        // Invariant 12: the cold key never holds the result role; no null key.
        prop_assert_ne!(&now.result_key, COLD_KEY.as_array());
        prop_assert_ne!(now.result_key, [0; 32]);
        // Invariant 3: paid days only grow, each one at most once.
        prop_assert!(now.last_paid_day >= before.last_paid_day);
        prop_assert!(self.paid_days.windows(2).all(|pair| pair[0] < pair[1]));
        prop_assert_eq!(
            now.last_paid_day,
            self.paid_days.last().copied().unwrap_or(0)
        );
        // Invariants 1 and 6: every token donated is in the pot or with a winner.
        let paid_out: u128 = self.winner_balances.iter().map(|b| u128::from(*b)).sum();
        prop_assert_eq!(self.donated, u128::from(self.pot_balance) + paid_out);
        Ok(())
    }
}

/// Invariants 1 and 8: no instruction writes the pot account, the `Pot` SOL or
/// any account other than `State`.
fn check_only_state_may_change(before: &[Spec], after: &[Spec]) -> Result<(), TestCaseError> {
    prop_assert_eq!(before.len(), after.len());
    for (index, (old, new)) in before.iter().zip(after).enumerate() {
        if index == STATE_INDEX {
            prop_assert_eq!(
                (&old.address, &old.owner, old.lamports, old.data.len()),
                (&new.address, &new.owner, new.lamports, new.data.len())
            );
        } else {
            prop_assert_eq!(old, new, "account {} changed", index);
        }
    }
    Ok(())
}

fn who() -> impl Strategy<Value = Who> {
    prop_oneof![
        6 => Just(Who::Current),
        1 => Just(Who::Previous),
        1 => Just(Who::Initial),
        2 => Just(Who::Cold),
        1 => Just(Who::Attacker),
    ]
}

fn day_pick() -> impl Strategy<Value = DayPick> {
    prop_oneof![
        6 => Just(DayPick::PayableNow),
        2 => (-3i8..=3).prop_map(DayPick::Offset),
        1 => Just(DayPick::LastPaid),
        1 => any::<u64>().prop_map(DayPick::Any),
    ]
}

fn destination() -> impl Strategy<Value = Destination> {
    prop_oneof![
        6 => (0..WINNERS).prop_map(Destination::Winner),
        1 => Just(Destination::PotTokenAccount),
        1 => Just(Destination::HeldByPot),
        1 => Just(Destination::Wallet),
    ]
}

fn new_key() -> impl Strategy<Value = NewKey> {
    prop_oneof![
        5 => Just(NewKey::Fresh),
        1 => Just(NewKey::Current),
        1 => Just(NewKey::Previous),
        1 => Just(NewKey::Cold),
        1 => Just(NewKey::Null),
    ]
}

fn co_signer() -> impl Strategy<Value = CoSigner> {
    prop_oneof![
        8 => Just(CoSigner::NewKey),
        1 => Just(CoSigner::NewKeyUnsigned),
        1 => Just(CoSigner::Other),
    ]
}

fn step() -> impl Strategy<Value = Step> {
    prop_oneof![
        3 => (1u64..=10_000_000_000_000).prop_map(Step::Donate),
        3 => prop_oneof![0i64..=120, 0i64..=2 * 86_400].prop_map(Step::Wait),
        5 => (day_pick(), who(), prop::bool::weighted(0.9), destination()).prop_map(
            |(day, signer, signs, destination)| Step::Pay { day, signer, signs, destination }
        ),
        2 => (
            prop_oneof![3 => Just(Who::Cold), 1 => who()],
            prop::bool::weighted(0.9),
            new_key(),
            co_signer(),
        )
            .prop_map(|(signer, signs, new_key, co_signer)| Step::Rotate {
                signer,
                signs,
                new_key,
                co_signer,
            }),
        1 => Just(Step::InitAgain),
    ]
}

fn cases() -> u32 {
    std::env::var("PROPTEST_CASES")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(DEFAULT_CASES)
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(cases()))]

    #[test]
    fn invariants_hold_after_any_sequence(steps in prop::collection::vec(step(), 1..80)) {
        let mut world = World::new();
        for step in &steps {
            world.apply(step)?;
        }
    }
}

/// Guards the generator: random sequences must reach successful payments and
/// rotations often, or the property above would prove little.
#[test]
fn random_sequences_reach_payments_and_rotations() {
    use proptest::strategy::ValueTree;
    let mut runner = proptest::test_runner::TestRunner::deterministic();
    let (mut paid, mut rotated, mut steps_run) = (0, 0, 0);
    for _ in 0..200 {
        let steps = prop::collection::vec(step(), 1..80)
            .new_tree(&mut runner)
            .unwrap()
            .current();
        let mut world = World::new();
        for step in &steps {
            steps_run += 1;
            match world.apply(step).unwrap() {
                Effect::Paid(_) => paid += 1,
                Effect::Rotated => rotated += 1,
                _ => {}
            }
        }
    }
    println!("{steps_run} steps: {paid} payments, {rotated} rotations");
    assert!(paid >= 200, "only {paid} payments");
    assert!(rotated >= 200, "only {rotated} rotations");
}

#[test]
fn scripted_sequence_exercises_every_success_path() {
    let mut world = World::new();
    let paid_today = |world: &mut World| {
        world.apply(&Step::Pay {
            day: DayPick::PayableNow,
            signer: Who::Current,
            signs: true,
            destination: Destination::Winner(0),
        })
    };
    let (open_day, _) = payout_window(DAY).unwrap();

    assert_eq!(world.apply(&Step::Donate(700)).unwrap(), Effect::Donated);
    assert_eq!(
        world.apply(&Step::Wait(open_day - START)).unwrap(),
        Effect::Waited
    );
    assert_eq!(paid_today(&mut world).unwrap(), Effect::Paid(700));
    assert_eq!(
        paid_today(&mut world).unwrap(),
        Effect::Rejected(ProgramError::Custom(PotError::DayAlreadyPaid as u32))
    );

    let without_co_signature = Step::Rotate {
        signer: Who::Cold,
        signs: true,
        new_key: NewKey::Fresh,
        co_signer: CoSigner::NewKeyUnsigned,
    };
    assert_eq!(
        world.apply(&without_co_signature).unwrap(),
        Effect::Rejected(ProgramError::Custom(PotError::NewResultKeyNotSigner as u32))
    );
    let rotation = Step::Rotate {
        signer: Who::Cold,
        signs: true,
        new_key: NewKey::Fresh,
        co_signer: CoSigner::NewKey,
    };
    assert_eq!(world.apply(&rotation).unwrap(), Effect::Rotated);
    world.apply(&Step::Donate(55)).unwrap();
    world.apply(&Step::Wait(86_400)).unwrap();
    let by_previous = Step::Pay {
        day: DayPick::PayableNow,
        signer: Who::Previous,
        signs: true,
        destination: Destination::Winner(1),
    };
    assert_eq!(
        world.apply(&by_previous).unwrap(),
        Effect::Rejected(ProgramError::Custom(PotError::NotResultKey as u32))
    );
    let by_cold = Step::Pay {
        day: DayPick::PayableNow,
        signer: Who::Cold,
        signs: true,
        destination: Destination::Winner(1),
    };
    assert_eq!(
        world.apply(&by_cold).unwrap(),
        Effect::Rejected(ProgramError::Custom(PotError::NotResultKey as u32))
    );
    assert_eq!(paid_today(&mut world).unwrap(), Effect::Paid(55));
    assert_eq!(
        world.apply(&Step::InitAgain).unwrap(),
        Effect::Rejected(ProgramError::Custom(PotError::AlreadyInitialized as u32))
    );
    assert_eq!(world.paid_days, vec![DAY, DAY + 1]);
    assert_eq!(world.winner_balances[0], 755);
}
