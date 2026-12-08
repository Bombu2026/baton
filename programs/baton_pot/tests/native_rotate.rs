//! Off-chain run of `rotate`: invariants 2 and 12 of docs/plan.md, Phase 4.
//! `rotate` makes no CPI and reads no sysvar, so the full dispatch path runs here.

mod common;

use common::*;

fn fresh_key() -> Address {
    label("fresh-result-key")
}

fn initial_state(last_paid_day: u64) -> Vec<u8> {
    state_data(last_paid_day, &INITIAL_RESULT_KEY)
}

/// Every account is byte for byte what it was, State included.
fn assert_untouched<T>(before: &[Spec], outcome: &Outcome<T>) {
    assert_eq!(before, &outcome.accounts[..]);
}

// --- success -------------------------------------------------------------------

#[test]
fn rotate_installs_the_new_key_and_keeps_the_paid_day() {
    let specs = rotate_specs(initial_state(DAY), &fresh_key());
    let outcome = rotate_to(&specs, &fresh_key());
    assert_eq!(outcome.result, Ok(()));
    assert_eq!(
        outcome.state(),
        PotState {
            last_paid_day: DAY,
            result_key: *fresh_key().as_array(),
        }
    );
}

#[test]
fn rotate_touches_only_the_result_key_bytes_and_no_balance() {
    let specs = rotate_specs(initial_state(DAY), &fresh_key());
    let outcome = rotate_to(&specs, &fresh_key());
    let before = &specs[STATE_INDEX];
    let after = &outcome.accounts[STATE_INDEX];
    assert_eq!(outcome.accounts[0], specs[0]);
    assert_eq!(
        (
            &after.address,
            &after.owner,
            after.lamports,
            after.data.len()
        ),
        (
            &before.address,
            &before.owner,
            before.lamports,
            before.data.len()
        )
    );
    assert_eq!(
        after.data[..state::RESULT_KEY_OFFSET],
        before.data[..state::RESULT_KEY_OFFSET]
    );
    assert_eq!(
        after.data[state::RESULT_KEY_OFFSET..],
        fresh_key().as_ref()[..]
    );
}

#[test]
fn rotate_runs_through_the_dispatcher() {
    let specs = rotate_specs(initial_state(0), &fresh_key());
    let outcome = run(&specs, |accounts| {
        process_instruction(&ID, accounts, &rotate_data(fresh_key().as_ref()))
    });
    assert_eq!(outcome.result, Ok(()));
    assert_eq!(outcome.state().result_key, *fresh_key().as_array());
}

#[test]
fn rotate_can_return_to_a_former_key() {
    let state = state_data(DAY, &fresh_key());
    let outcome = rotate_to(
        &rotate_specs(state, &INITIAL_RESULT_KEY),
        &INITIAL_RESULT_KEY,
    );
    assert_eq!(outcome.result, Ok(()));
    assert_eq!(outcome.state().result_key, *INITIAL_RESULT_KEY.as_array());
}

// --- invariant 2: only the current key pays -----------------------------------

#[test]
fn after_rotation_the_old_key_fails_and_the_new_key_pays() {
    let rotated = rotate_to(&rotate_specs(initial_state(0), &fresh_key()), &fresh_key());
    assert_eq!(rotated.result, Ok(()));
    let state = rotated.accounts[STATE_INDEX].data.clone();

    let by_old = pay_at(
        &pay_specs_with(&INITIAL_RESULT_KEY, state.clone(), POT_BALANCE),
        DAY,
        open(),
    );
    assert_eq!(by_old.result, err(PotError::NotResultKey));
    assert_eq!(by_old.state().last_paid_day, 0);

    let by_new = pay_at(
        &pay_specs_with(&fresh_key(), state, POT_BALANCE),
        DAY,
        open(),
    );
    assert_eq!(by_new.result, Ok(POT_BALANCE));
    assert_eq!(by_new.state().last_paid_day, DAY);
}

// --- invariant 12: only the cold key rotates; it never pays --------------------

#[test]
fn rotate_rejects_any_other_signer() {
    for signer in [INITIAL_RESULT_KEY, label("attacker"), POT_ADDRESS, ID] {
        let specs = with(
            &rotate_specs(initial_state(0), &fresh_key()),
            0,
            Spec::new(signer, SYSTEM_PROGRAM_ID).signer(),
        );
        let outcome = rotate_to(&specs, &fresh_key());
        assert_eq!(outcome.result, err(PotError::NotColdKey));
        assert_untouched(&specs, &outcome);
    }
}

#[test]
fn rotate_requires_the_cold_key_signature() {
    let specs = with(
        &rotate_specs(initial_state(0), &fresh_key()),
        0,
        Spec::new(COLD_KEY, SYSTEM_PROGRAM_ID),
    );
    let outcome = rotate_to(&specs, &fresh_key());
    assert_eq!(outcome.result, err(PotError::ColdKeyNotSigner));
    assert_untouched(&specs, &outcome);
}

#[test]
fn rotate_refuses_to_make_the_cold_key_a_result_key() {
    let specs = rotate_specs(initial_state(0), &COLD_KEY);
    let outcome = rotate_to(&specs, &COLD_KEY);
    assert_eq!(outcome.result, err(PotError::ResultKeyIsColdKey));
    assert_untouched(&specs, &outcome);
}

// --- the new result key co-signs -------------------------------------------------

#[test]
fn rotate_requires_the_new_result_key_signature() {
    let base = rotate_specs(initial_state(0), &fresh_key());
    let unsigned = Spec {
        signer: false,
        ..base[NEW_KEY_INDEX].clone()
    };
    let specs = with(&base, NEW_KEY_INDEX, unsigned);
    let outcome = rotate_to(&specs, &fresh_key());
    assert_eq!(outcome.result, err(PotError::NewResultKeyNotSigner));
    assert_untouched(&specs, &outcome);
}

#[test]
fn rotate_rejects_a_key_that_differs_from_the_co_signer() {
    let specs = rotate_specs(initial_state(0), &label("someone-else"));
    let outcome = rotate_to(&specs, &fresh_key());
    assert_eq!(outcome.result, err(PotError::NewResultKeyMismatch));
    assert_untouched(&specs, &outcome);
}

#[test]
fn rotate_ignores_a_co_signer_whose_key_is_not_in_the_data() {
    for co_signer in [COLD_KEY, INITIAL_RESULT_KEY, STATE_ADDRESS] {
        let specs = rotate_specs(initial_state(0), &co_signer);
        let outcome = rotate_to(&specs, &fresh_key());
        assert_eq!(outcome.result, err(PotError::NewResultKeyMismatch));
        assert_untouched(&specs, &outcome);
    }
}

// --- edge cases of the new key -------------------------------------------------

#[test]
fn rotate_rejects_the_null_key() {
    let specs = rotate_specs(initial_state(0), &SYSTEM_PROGRAM_ID);
    let outcome = rotate_to(&specs, &SYSTEM_PROGRAM_ID);
    assert_eq!(outcome.result, err(PotError::NullResultKey));
    assert_untouched(&specs, &outcome);
}

#[test]
fn rotate_rejects_an_unchanged_key() {
    let specs = rotate_specs(initial_state(0), &INITIAL_RESULT_KEY);
    let outcome = rotate_to(&specs, &INITIAL_RESULT_KEY);
    assert_eq!(outcome.result, err(PotError::UnchangedResultKey));
    assert_untouched(&specs, &outcome);
}

#[test]
fn rotate_rejects_truncated_or_extra_data() {
    let specs = rotate_specs(initial_state(0), &fresh_key());
    for len in [0, 1, 31, 33, 64] {
        let outcome = run(&specs, |accounts| {
            process_instruction(&ID, accounts, &rotate_data(&vec![7; len]))
        });
        assert_eq!(
            outcome.result,
            err(PotError::InvalidInstruction),
            "{len} bytes"
        );
        assert_untouched(&specs, &outcome);
    }
}

#[test]
fn rotate_under_another_program_id_is_rejected() {
    let specs = rotate_specs(initial_state(0), &fresh_key());
    let outcome = run(&specs, |accounts| {
        process_instruction(&label("copy"), accounts, &rotate_data(fresh_key().as_ref()))
    });
    assert_eq!(outcome.result, err(PotError::WrongProgramId));
    assert_untouched(&specs, &outcome);
}

// --- accounts ---------------------------------------------------------------------

#[test]
fn rotate_rejects_missing_or_extra_accounts() {
    let base = rotate_specs(initial_state(0), &fresh_key());
    let extra: Vec<Spec> = base
        .iter()
        .cloned()
        .chain([Spec::new(label("extra"), SYSTEM_PROGRAM_ID)])
        .collect();
    for specs in [vec![], base[..1].to_vec(), base[..2].to_vec(), extra] {
        let outcome = rotate_to(&specs, &fresh_key());
        assert_eq!(outcome.result, err(PotError::WrongAccountCount));
        assert_untouched(&specs, &outcome);
    }
}

#[test]
fn rotate_rejects_a_substituted_or_corrupt_state() {
    let base = rotate_specs(initial_state(0), &fresh_key());
    let elsewhere = Spec {
        address: label("fake-state"),
        ..base[STATE_INDEX].clone()
    };
    let foreign_owner = Spec {
        owner: label("other-program"),
        ..base[STATE_INDEX].clone()
    };
    let garbage = Spec {
        data: vec![9; STATE_LEN],
        ..base[STATE_INDEX].clone()
    };
    let truncated = Spec {
        data: initial_state(0)[..9].to_vec(),
        ..base[STATE_INDEX].clone()
    };
    for state in [elsewhere, foreign_owner, garbage, truncated] {
        let specs = with(&base, STATE_INDEX, state);
        let outcome = rotate_to(&specs, &fresh_key());
        assert_eq!(outcome.result, err(PotError::WrongState));
        assert_untouched(&specs, &outcome);
    }
}

#[test]
fn rotate_rejects_a_read_only_state() {
    let base = rotate_specs(initial_state(0), &fresh_key());
    let read_only = Spec {
        writable: false,
        ..base[STATE_INDEX].clone()
    };
    let specs = with(&base, STATE_INDEX, read_only);
    let outcome = rotate_to(&specs, &fresh_key());
    assert_eq!(outcome.result, err(PotError::StateNotWritable));
    assert_untouched(&specs, &outcome);
}

#[test]
fn rotate_before_init_is_rejected() {
    let not_created = Spec {
        lamports: 0,
        ..Spec::new(STATE_ADDRESS, SYSTEM_PROGRAM_ID).writable()
    };
    let specs = with(
        &rotate_specs(initial_state(0), &fresh_key()),
        STATE_INDEX,
        not_created,
    );
    let outcome = rotate_to(&specs, &fresh_key());
    assert_eq!(outcome.result, err(PotError::WrongState));
    assert_untouched(&specs, &outcome);
}
