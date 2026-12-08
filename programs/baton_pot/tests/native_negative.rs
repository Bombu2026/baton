//! Task 4.5 of docs/plan.md: every instruction against duplicated, missing or
//! extra accounts, unknown discriminators and malformed data. A rejected call
//! must leave every account exactly as it was.

mod common;

use baton_pot::instruction::{
    INIT_DISCRIMINATOR, PAY_DISCRIMINATOR, PAY_MAX_DATA_LEN, PAY_MIN_DATA_LEN, ROTATE_DATA_LEN,
    ROTATE_DISCRIMINATOR,
};
use common::*;
use proptest::prelude::*;

const POT_TOKEN_ACCOUNT_INDEX: usize = 3;

fn assert_untouched<T: core::fmt::Debug>(before: &[Spec], outcome: &Outcome<T>, case: &str) {
    assert!(outcome.result.is_err(), "{case}: {:?}", outcome.result);
    assert_eq!(before, &outcome.accounts[..], "{case}: an account changed");
}

fn duplicated(len: usize, position: usize, source: usize) -> Vec<usize> {
    (0..len)
        .map(|i| if i == position { source } else { i })
        .collect()
}

fn rotate_specs_now() -> Vec<Spec> {
    rotate_specs(state_data(0, &INITIAL_RESULT_KEY), &label("fresh"))
}

// --- duplicated accounts ----------------------------------------------------------

fn pay_duplicate_error(position: usize, source: usize) -> PotError {
    match position {
        0 => PotError::NotResultKey,
        1 => PotError::WrongState,
        2 => PotError::WrongPot,
        3 => PotError::WrongPotTokenAccount,
        4 if source == POT_TOKEN_ACCOUNT_INDEX => PotError::DestinationIsPot,
        4 => PotError::WrongDestination,
        5 => PotError::WrongMint,
        6 => PotError::WrongTokenProgram,
        _ => PotError::WrongMemoProgram,
    }
}

#[test]
fn pay_rejects_every_account_passed_twice() {
    let specs = pay_specs(0, POT_BALANCE);
    for position in 0..specs.len() {
        for source in (0..specs.len()).filter(|s| *s != position) {
            let layout = duplicated(specs.len(), position, source);
            let outcome = run_layout(&specs, &layout, |accounts| {
                pay::process(accounts, DAY, MEMO, open())
            });
            let case = format!("account {source} also at position {position}");
            assert_eq!(
                outcome.result,
                err(pay_duplicate_error(position, source)),
                "{case}"
            );
            assert_untouched(&specs, &outcome, &case);
        }
    }
}

#[test]
fn rotate_rejects_every_account_passed_twice() {
    let specs = rotate_specs_now();
    let cases = [
        (0, 1, PotError::NotColdKey),
        (0, 2, PotError::NotColdKey),
        (1, 0, PotError::WrongState),
        (1, 2, PotError::WrongState),
        (2, 0, PotError::NewResultKeyMismatch),
        (2, 1, PotError::NewResultKeyMismatch),
    ];
    for (position, source, expected) in cases {
        let layout = duplicated(specs.len(), position, source);
        let outcome = run_layout(&specs, &layout, |accounts| {
            rotate::process(accounts, label("fresh").as_array())
        });
        assert_eq!(outcome.result, err(expected));
        assert_untouched(&specs, &outcome, "rotate duplicate");
    }
}

#[test]
fn init_rejects_every_account_passed_twice() {
    let specs = init_specs();
    let cases = [
        (0, 1, PotError::PayerNotSigner),
        (0, 2, PotError::PayerNotSigner),
        (1, 0, PotError::WrongState),
        (1, 2, PotError::WrongState),
        (2, 0, PotError::WrongSystemProgram),
        (2, 1, PotError::WrongSystemProgram),
    ];
    for (position, source, expected) in cases {
        let layout = duplicated(specs.len(), position, source);
        let outcome = run_layout(&specs, &layout, |accounts| init::process(accounts, 953_520));
        assert_eq!(outcome.result, err(expected), "{source} at {position}");
        assert_untouched(&specs, &outcome, "init duplicate");
    }
}

// --- missing or extra accounts ------------------------------------------------------

fn resized(specs: &[Spec], count: usize) -> Vec<Spec> {
    (0..count)
        .map(|i| {
            specs
                .get(i)
                .cloned()
                .unwrap_or_else(|| Spec::new(label(&format!("extra-{i}")), SYSTEM_PROGRAM_ID))
        })
        .collect()
}

#[test]
fn every_instruction_requires_its_exact_account_count() {
    let pay_base = pay_specs(0, POT_BALANCE);
    let rotate_base = rotate_specs_now();
    let init_base = init_specs();
    for count in 0..=12 {
        if count != pay_base.len() {
            let specs = resized(&pay_base, count);
            let outcome = run(&specs, |accounts| pay::process(accounts, DAY, MEMO, open()));
            assert_eq!(
                outcome.result,
                err(PotError::WrongAccountCount),
                "pay, {count}"
            );
            assert_untouched(&specs, &outcome, "pay count");
        }
        if count != rotate_base.len() {
            let specs = resized(&rotate_base, count);
            let outcome = run(&specs, |accounts| {
                rotate::process(accounts, label("fresh").as_array())
            });
            assert_eq!(
                outcome.result,
                err(PotError::WrongAccountCount),
                "rotate, {count}"
            );
            assert_untouched(&specs, &outcome, "rotate count");
        }
        if count != init_base.len() {
            let specs = resized(&init_base, count);
            assert_eq!(
                init_with(&specs),
                err(PotError::WrongAccountCount),
                "init, {count}"
            );
        }
    }
}

// --- substituted accounts, one position at a time -------------------------------------

fn impostor(original: &Spec) -> Spec {
    Spec {
        address: label("impostor"),
        ..original.clone()
    }
}

#[test]
fn every_fixed_account_of_every_instruction_rejects_an_impostor() {
    let pay_base = pay_specs(0, POT_BALANCE);
    let pay_cases = [
        (0, PotError::NotResultKey),
        (1, PotError::WrongState),
        (2, PotError::WrongPot),
        (3, PotError::WrongPotTokenAccount),
        (5, PotError::WrongMint),
        (6, PotError::WrongTokenProgram),
        (7, PotError::WrongMemoProgram),
    ];
    for (position, expected) in pay_cases {
        let specs = with(&pay_base, position, impostor(&pay_base[position]));
        let outcome = pay_at(&specs, DAY, open());
        assert_eq!(outcome.result, err(expected), "pay position {position}");
        assert_untouched(&specs, &outcome, "pay impostor");
    }

    let rotate_base = rotate_specs_now();
    let rotate_cases = [
        (0, PotError::NotColdKey),
        (1, PotError::WrongState),
        (2, PotError::NewResultKeyMismatch),
    ];
    for (position, expected) in rotate_cases {
        let specs = with(&rotate_base, position, impostor(&rotate_base[position]));
        let outcome = rotate_to(&specs, &label("fresh"));
        assert_eq!(outcome.result, err(expected), "rotate position {position}");
        assert_untouched(&specs, &outcome, "rotate impostor");
    }

    let init_base = init_specs();
    for (position, expected) in [(1, PotError::WrongState), (2, PotError::WrongSystemProgram)] {
        let specs = with(&init_base, position, impostor(&init_base[position]));
        assert_eq!(init_with(&specs), err(expected), "init position {position}");
    }
}

// --- discriminators and data -------------------------------------------------------------

fn account_sets() -> [(&'static str, Vec<Spec>); 3] {
    [
        ("init", init_specs()),
        ("pay", pay_specs(0, POT_BALANCE)),
        ("rotate", rotate_specs_now()),
    ]
}

#[test]
fn unknown_discriminators_are_rejected_with_any_account_set() {
    for (name, specs) in account_sets() {
        for discriminator in 3..=u8::MAX {
            for tail in [0, 8, 32, 40] {
                let data = [&[discriminator][..], &vec![0; tail]].concat();
                let outcome = run(&specs, |accounts| process_instruction(&ID, accounts, &data));
                assert_eq!(
                    outcome.result,
                    err(PotError::InvalidInstruction),
                    "{name}, discriminator {discriminator}"
                );
                assert_untouched(&specs, &outcome, name);
            }
        }
    }
}

#[test]
fn malformed_data_of_each_known_instruction_is_rejected() {
    let malformed: Vec<Vec<u8>> = (2..=40)
        .map(|len| [&[INIT_DISCRIMINATOR][..], &vec![0; len - 1]].concat())
        .chain(
            (1..PAY_MIN_DATA_LEN).map(|len| [&[PAY_DISCRIMINATOR][..], &vec![0; len - 1]].concat()),
        )
        .chain([[&[PAY_DISCRIMINATOR][..], &vec![b'a'; PAY_MAX_DATA_LEN]].concat()])
        .chain(
            (1..=ROTATE_DATA_LEN + 8)
                .filter(|len| *len != ROTATE_DATA_LEN)
                .map(|len| [&[ROTATE_DISCRIMINATOR][..], &vec![7; len - 1]].concat()),
        )
        .chain([vec![]])
        .collect();
    for (name, specs) in account_sets() {
        for data in &malformed {
            let outcome = run(&specs, |accounts| process_instruction(&ID, accounts, data));
            assert_eq!(
                outcome.result,
                err(PotError::InvalidInstruction),
                "{name}, {} bytes",
                data.len()
            );
            assert_untouched(&specs, &outcome, name);
        }
    }
}

#[test]
fn every_instruction_refuses_to_run_under_another_program_id() {
    let rotate_data = rotate_data(label("fresh").as_ref());
    let pay_data = [&[PAY_DISCRIMINATOR][..], &DAY.to_le_bytes(), MEMO].concat();
    let cases = [
        (init_specs(), vec![INIT_DISCRIMINATOR]),
        (pay_specs(0, POT_BALANCE), pay_data),
        (rotate_specs_now(), rotate_data),
    ];
    for (specs, data) in cases {
        let outcome = run(&specs, |accounts| {
            process_instruction(&label("copy-of-baton-pot"), accounts, &data)
        });
        assert_eq!(outcome.result, err(PotError::WrongProgramId));
        assert_untouched(&specs, &outcome, "program id");
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2_000))]

    /// With the rotate accounts, any data either is the one valid rotation, to
    /// the co-signing key, or changes nothing at all.
    #[test]
    fn arbitrary_data_never_changes_state_unless_it_is_a_valid_rotation(
        data in prop_oneof![
            9 => prop::collection::vec(any::<u8>(), 0..64),
            1 => Just(rotate_data(label("fresh").as_ref())),
        ],
    ) {
        let specs = rotate_specs_now();
        let outcome = run(&specs, |accounts| process_instruction(&ID, accounts, &data));
        let valid_rotation = data.len() == ROTATE_DATA_LEN
            && data[0] == ROTATE_DISCRIMINATOR
            && data[1..] == label("fresh").as_ref()[..];
        if valid_rotation {
            prop_assert_eq!(&outcome.result, &Ok(()));
            prop_assert_eq!(&outcome.state().result_key[..], &data[1..]);
        } else {
            prop_assert!(outcome.result.is_err());
            prop_assert_eq!(&specs[..], &outcome.accounts[..]);
        }
    }
}
