//! Off-chain run of the real `init` and `pay` processors. See `common` for what
//! the harness proves and what it leaves to `tests-svm`.

mod common;

use common::*;

fn last_paid(outcome: &Outcome<u64>) -> u64 {
    outcome.state().last_paid_day
}

fn assert_nothing_but_state_changed<T>(before: &[Spec], outcome: &Outcome<T>) {
    for (index, (old, new)) in before.iter().zip(&outcome.accounts).enumerate() {
        if index != STATE_INDEX {
            assert_eq!(old, new, "account {index} changed");
        }
    }
}

// --- pay: happy path -------------------------------------------------------

#[test]
fn pay_records_the_day_and_sends_the_whole_balance() {
    let specs = pay_specs(0, POT_BALANCE);
    let outcome = pay_at(&specs, DAY, open());
    assert_eq!(outcome.result, Ok(POT_BALANCE));
    assert_eq!(last_paid(&outcome), DAY);
    assert_eq!(outcome.state().result_key, *INITIAL_RESULT_KEY.as_array());
    assert_nothing_but_state_changed(&specs, &outcome);
}

#[test]
fn pay_does_not_need_the_winner_signature() {
    let specs = pay_specs(0, POT_BALANCE);
    let signers: Vec<&Address> = specs
        .iter()
        .filter(|s| s.signer)
        .map(|s| &s.address)
        .collect();
    assert_eq!(signers, vec![&INITIAL_RESULT_KEY]);
    assert_eq!(pay_at(&specs, DAY, open()).result, Ok(POT_BALANCE));
}

// --- invariant 6: the amount is the balance --------------------------------

#[test]
fn pay_sends_exactly_the_balance_read_at_payment_time() {
    for balance in [1, 999, POT_BALANCE, u64::MAX] {
        let outcome = pay_at(&pay_specs(0, balance), DAY, open());
        assert_eq!(outcome.result, Ok(balance));
    }
}

// --- invariant 2: the current result key, read from State -------------------

#[test]
fn pay_rejects_another_signer() {
    let specs = with(
        &pay_specs(0, POT_BALANCE),
        0,
        Spec::new(label("attacker"), SYSTEM_PROGRAM_ID).signer(),
    );
    let outcome = pay_at(&specs, DAY, open());
    assert_eq!(outcome.result, err(PotError::NotResultKey));
    assert_eq!(last_paid(&outcome), 0);
}

#[test]
fn pay_rejects_result_key_without_signature() {
    let specs = with(
        &pay_specs(0, POT_BALANCE),
        0,
        Spec::new(INITIAL_RESULT_KEY, SYSTEM_PROGRAM_ID),
    );
    assert_eq!(
        pay_at(&specs, DAY, open()).result,
        err(PotError::ResultKeyNotSigner)
    );
}

#[test]
fn pay_follows_the_key_stored_in_state_not_the_initial_constant() {
    let rotated = label("rotated-result-key");
    let state = state_data(0, &rotated);
    let by_rotated = pay_at(
        &pay_specs_with(&rotated, state.clone(), POT_BALANCE),
        DAY,
        open(),
    );
    assert_eq!(by_rotated.result, Ok(POT_BALANCE));

    let by_initial = pay_at(
        &pay_specs_with(&INITIAL_RESULT_KEY, state, POT_BALANCE),
        DAY,
        open(),
    );
    assert_eq!(by_initial.result, err(PotError::NotResultKey));
    assert_eq!(last_paid(&by_initial), 0);
}

// --- invariant 12: the cold key cannot pay ----------------------------------

#[test]
fn pay_rejects_the_cold_key() {
    let specs = pay_specs_with(&COLD_KEY, state_data(0, &INITIAL_RESULT_KEY), POT_BALANCE);
    let outcome = pay_at(&specs, DAY, open());
    assert_eq!(outcome.result, err(PotError::NotResultKey));
    assert_nothing_but_state_changed(&specs, &outcome);
    assert_eq!(last_paid(&outcome), 0);
}

// --- invariant 3: one payment per day, increasing days --------------------

#[test]
fn pay_rejects_the_same_day_twice() {
    let outcome = pay_at(&pay_specs(DAY, POT_BALANCE), DAY, open());
    assert_eq!(outcome.result, err(PotError::DayAlreadyPaid));
    assert_eq!(last_paid(&outcome), DAY);
}

#[test]
fn pay_rejects_a_day_before_the_last_paid_one() {
    let (next_open, _) = payout_window(DAY + 1).unwrap();
    let outcome = pay_at(&pay_specs(DAY + 1, POT_BALANCE), DAY, next_open);
    assert_eq!(outcome.result, err(PotError::DayAlreadyPaid));
}

#[test]
fn pay_accepts_the_day_after_the_last_paid_one() {
    let (next_open, _) = payout_window(DAY + 1).unwrap();
    let outcome = pay_at(&pay_specs(DAY, POT_BALANCE), DAY + 1, next_open);
    assert_eq!(outcome.result, Ok(POT_BALANCE));
    assert_eq!(last_paid(&outcome), DAY + 1);
}

// --- invariants 4 and 5: time window --------------------------------------

#[test]
fn pay_rejects_one_second_before_the_window_opens() {
    let outcome = pay_at(&pay_specs(0, POT_BALANCE), DAY, open() - 1);
    assert_eq!(outcome.result, err(PotError::TooEarly));
    assert_eq!(last_paid(&outcome), 0);
}

#[test]
fn pay_accepts_the_last_second_of_the_window() {
    assert_eq!(
        pay_at(&pay_specs(0, POT_BALANCE), DAY, end() - 1).result,
        Ok(POT_BALANCE)
    );
}

#[test]
fn pay_rejects_once_the_window_has_closed() {
    let outcome = pay_at(&pay_specs(0, POT_BALANCE), DAY, end());
    assert_eq!(outcome.result, err(PotError::TooLate));
    assert_eq!(last_paid(&outcome), 0);
}

#[test]
fn pay_rejects_a_future_day() {
    assert_eq!(
        pay_at(&pay_specs(0, POT_BALANCE), DAY + 1, open()).result,
        err(PotError::TooEarly)
    );
}

#[test]
fn pay_rejects_a_day_that_overflows_the_clock() {
    assert_eq!(
        pay_at(&pay_specs(0, POT_BALANCE), u64::MAX, i64::MAX).result,
        err(PotError::DayOutOfRange)
    );
}

// --- E6: empty pot and the pot as destination -------------------------------

#[test]
fn pay_refuses_an_empty_pot_and_keeps_the_day_open() {
    let specs = pay_specs(0, 0);
    let outcome = pay_at(&specs, DAY, open());
    assert_eq!(outcome.result, err(PotError::EmptyPot));
    assert_eq!(last_paid(&outcome), 0);
    assert_nothing_but_state_changed(&specs, &outcome);
    assert_eq!(outcome.accounts[STATE_INDEX], specs[STATE_INDEX]);

    let funded = pay_specs(0, 1);
    assert_eq!(pay_at(&funded, DAY, open()).result, Ok(1));
}

#[test]
fn pay_rejects_the_pot_as_destination() {
    let base = pay_specs(0, POT_BALANCE);
    let specs = with(&base, DESTINATION_INDEX, base[3].clone());
    let outcome = pay_at(&specs, DAY, open());
    assert_eq!(outcome.result, err(PotError::DestinationIsPot));
    assert_eq!(last_paid(&outcome), 0);
}

#[test]
fn pay_rejects_any_other_token_account_held_by_the_pot() {
    let base = pay_specs(0, POT_BALANCE);
    let held_by_pot = Spec::new(label("second-account-of-pot"), TOKEN_2022_PROGRAM_ID)
        .writable()
        .data(token_account(&MINT, &POT_ADDRESS, 0));
    let outcome = pay_at(&with(&base, DESTINATION_INDEX, held_by_pot), DAY, open());
    assert_eq!(outcome.result, err(PotError::DestinationIsPot));
    assert_eq!(last_paid(&outcome), 0);
}

#[test]
fn pay_rejects_a_destination_that_is_not_a_token_account_of_the_mint() {
    let base = pay_specs(0, POT_BALANCE);
    let wallet = Spec::new(label("winner"), SYSTEM_PROGRAM_ID).writable();
    let classic = Spec {
        owner: TOKEN_CLASSIC,
        ..winner_account()
    };
    let other_mint = winner_account().data(token_account(&label("other-mint"), &label("w"), 0));
    let a_mint = Spec::new(label("some-mint"), TOKEN_2022_PROGRAM_ID)
        .writable()
        .data(vec![0; MINT_ACCOUNT_LEN]);
    let short = winner_account().data(vec![0; 82]);
    for destination in [wallet, classic, other_mint, a_mint, short] {
        let outcome = pay_at(&with(&base, DESTINATION_INDEX, destination), DAY, open());
        assert_eq!(outcome.result, err(PotError::WrongDestination));
        assert_eq!(last_paid(&outcome), 0);
    }
}

#[test]
fn pay_accepts_a_destination_with_more_extensions() {
    let mut data = token_account(&MINT, &label("winner"), 0);
    data.extend_from_slice(&[8, 0, 1, 0, 1]); // MemoTransfer, required
    let destination = winner_account().data(data);
    let specs = with(&pay_specs(0, POT_BALANCE), DESTINATION_INDEX, destination);
    assert_eq!(pay_at(&specs, DAY, open()).result, Ok(POT_BALANCE));
}

// --- invariant 1: substituted accounts ---------------------------------------

#[test]
fn pay_rejects_a_substituted_state() {
    let base = pay_specs(0, POT_BALANCE);
    let elsewhere = Spec::new(label("fake-state"), ID)
        .writable()
        .data(state_data(0, &INITIAL_RESULT_KEY));
    assert_eq!(
        pay_at(&with(&base, STATE_INDEX, elsewhere), DAY, open()).result,
        err(PotError::WrongState)
    );
    let foreign_owner = Spec {
        owner: label("other-program"),
        ..base[STATE_INDEX].clone()
    };
    assert_eq!(
        pay_at(&with(&base, STATE_INDEX, foreign_owner), DAY, open()).result,
        err(PotError::WrongState)
    );
    for data in [
        vec![9; STATE_LEN],
        vec![],
        state_data(0, &INITIAL_RESULT_KEY)[..9].to_vec(),
    ] {
        let garbage = Spec {
            data,
            ..base[STATE_INDEX].clone()
        };
        assert_eq!(
            pay_at(&with(&base, STATE_INDEX, garbage), DAY, open()).result,
            err(PotError::WrongState)
        );
    }
}

#[test]
fn pay_rejects_a_read_only_state() {
    let base = pay_specs(0, POT_BALANCE);
    let read_only = Spec {
        writable: false,
        ..base[STATE_INDEX].clone()
    };
    assert_eq!(
        pay_at(&with(&base, STATE_INDEX, read_only), DAY, open()).result,
        err(PotError::StateNotWritable)
    );
}

#[test]
fn pay_rejects_a_substituted_pot() {
    let specs = with(
        &pay_specs(0, POT_BALANCE),
        2,
        Spec::new(label("fake-pot"), SYSTEM_PROGRAM_ID),
    );
    assert_eq!(pay_at(&specs, DAY, open()).result, err(PotError::WrongPot));
}

#[test]
fn pay_rejects_another_source_token_account() {
    let base = pay_specs(0, POT_BALANCE);
    let other_source = Spec {
        address: label("other-account-of-pot"),
        ..base[3].clone()
    };
    assert_eq!(
        pay_at(&with(&base, 3, other_source), DAY, open()).result,
        err(PotError::WrongPotTokenAccount)
    );
}

#[test]
fn pay_rejects_a_pot_account_with_wrong_owner_program_or_fields() {
    let base = pay_specs(0, POT_BALANCE);
    let classic = Spec {
        owner: TOKEN_CLASSIC,
        ..base[3].clone()
    };
    let wrong_mint = Spec {
        data: token_account(&label("fake-mint"), &POT_ADDRESS, 1),
        ..base[3].clone()
    };
    let wrong_holder = Spec {
        data: token_account(&MINT, &label("someone"), 1),
        ..base[3].clone()
    };
    let not_an_account = Spec {
        data: vec![0; 82],
        ..base[3].clone()
    };
    for spec in [classic, wrong_mint, wrong_holder, not_an_account] {
        assert_eq!(
            pay_at(&with(&base, 3, spec), DAY, open()).result,
            err(PotError::WrongPotTokenAccount)
        );
    }
}

#[test]
fn pay_rejects_a_fake_mint() {
    let base = pay_specs(0, POT_BALANCE);
    let fake = Spec::new(label("fake-mint"), TOKEN_2022_PROGRAM_ID).data(vec![0; MINT_ACCOUNT_LEN]);
    assert_eq!(
        pay_at(&with(&base, 5, fake), DAY, open()).result,
        err(PotError::WrongMint)
    );
    let foreign_owner = Spec {
        owner: TOKEN_CLASSIC,
        ..base[5].clone()
    };
    assert_eq!(
        pay_at(&with(&base, 5, foreign_owner), DAY, open()).result,
        err(PotError::WrongMint)
    );
}

#[test]
fn pay_rejects_the_classic_token_program() {
    let specs = with(
        &pay_specs(0, POT_BALANCE),
        6,
        Spec::new(TOKEN_CLASSIC, label("loader")),
    );
    assert_eq!(
        pay_at(&specs, DAY, open()).result,
        err(PotError::WrongTokenProgram)
    );
}

#[test]
fn pay_rejects_another_memo_program() {
    let specs = with(
        &pay_specs(0, POT_BALANCE),
        7,
        Spec::new(MEMO_V1, label("loader")),
    );
    assert_eq!(
        pay_at(&specs, DAY, open()).result,
        err(PotError::WrongMemoProgram)
    );
}

#[test]
fn pay_rejects_missing_or_extra_accounts() {
    let base = pay_specs(0, POT_BALANCE);
    let missing = &base[..7];
    let extra: Vec<Spec> = base
        .iter()
        .cloned()
        .chain([Spec::new(label("extra"), SYSTEM_PROGRAM_ID)])
        .collect();
    for specs in [missing.to_vec(), extra] {
        assert_eq!(
            pay_at(&specs, DAY, open()).result,
            err(PotError::WrongAccountCount)
        );
    }
}

// --- dispatch ----------------------------------------------------------------

#[test]
fn dispatch_rejects_another_program_id() {
    let outcome = run(&pay_specs(0, POT_BALANCE), |accounts| {
        process_instruction(&label("not-baton-pot"), accounts, &[0])
    });
    assert_eq!(outcome.result, err(PotError::WrongProgramId));
}

#[test]
fn dispatch_rejects_unknown_or_malformed_instructions() {
    for data in [
        vec![],
        vec![2],
        vec![3],
        vec![0, 0],
        vec![1, 0, 0],
        vec![1, 0, 0, 0, 0, 0, 0, 0, 0],
    ] {
        let outcome = run(&pay_specs(0, POT_BALANCE), |accounts| {
            process_instruction(&ID, accounts, &data)
        });
        assert_eq!(
            outcome.result,
            err(PotError::InvalidInstruction),
            "data {data:?}"
        );
    }
}

// --- init --------------------------------------------------------------------

#[test]
fn init_rejects_a_second_initialization() {
    let base = init_specs();
    let initialized = state_spec(state_data(DAY, &INITIAL_RESULT_KEY));
    assert_eq!(
        init_with(&with(&base, 1, initialized)),
        err(PotError::AlreadyInitialized)
    );
    let system_with_data = Spec::new(STATE_ADDRESS, SYSTEM_PROGRAM_ID)
        .writable()
        .data(vec![0; STATE_LEN]);
    assert_eq!(
        init_with(&with(&base, 1, system_with_data)),
        err(PotError::AlreadyInitialized)
    );
}

#[test]
fn init_rejects_a_substituted_state_or_system_program() {
    let base = init_specs();
    let fake_state = Spec::new(label("fake-state"), SYSTEM_PROGRAM_ID).writable();
    assert_eq!(
        init_with(&with(&base, 1, fake_state)),
        err(PotError::WrongState)
    );
    let fake_system = Spec::new(label("fake-system"), label("native-loader"));
    assert_eq!(
        init_with(&with(&base, 2, fake_system)),
        err(PotError::WrongSystemProgram)
    );
}

#[test]
fn init_requires_a_signing_payer() {
    let base = init_specs();
    let unsigned = Spec {
        signer: false,
        ..base[0].clone()
    };
    assert_eq!(
        init_with(&with(&base, 0, unsigned)),
        err(PotError::PayerNotSigner)
    );
}

#[test]
fn init_rejects_missing_or_extra_accounts() {
    let base = init_specs();
    assert_eq!(init_with(&base[..2]), err(PotError::WrongAccountCount));
    let extra: Vec<Spec> = base
        .iter()
        .cloned()
        .chain([Spec::new(label("extra"), SYSTEM_PROGRAM_ID)])
        .collect();
    assert_eq!(init_with(&extra), err(PotError::WrongAccountCount));
}

#[test]
fn init_starts_at_day_zero_with_the_engraved_result_key() {
    // Off-chain the CreateAccount CPI is a no-op, so `init` stops at its final
    // owner check. LiteSVM checks the written bytes in
    // `inv09_init_creates_a_rent_exempt_state_at_day_zero`.
    assert_eq!(
        init::initial_state(),
        PotState {
            last_paid_day: 0,
            result_key: *INITIAL_RESULT_KEY.as_array(),
        }
    );
    assert_ne!(init::initial_state().result_key, *COLD_KEY.as_array());
    assert_eq!(init_with(&init_specs()), err(PotError::WrongState));
}
