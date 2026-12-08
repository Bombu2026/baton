//! Invariants 2 and 12 of docs/plan.md, Phase 4, under LiteSVM: only the
//! current result key pays, only the cold key rotates, the cold key never pays
//! and a rotation moves no balance.

use baton_pot::{constants::*, error::PotError, state::RESULT_KEY_OFFSET};
use baton_pot_tests_svm::*;
use solana_address::Address;

const POT: u64 = 6_000_000;

fn new_key() -> Address {
    actor("new-result-key")
}

struct Balances {
    pot_tokens: u64,
    winner_tokens: u64,
    pot_sol: u64,
    pot_account_sol: u64,
    state_sol: u64,
    state_data: Vec<u8>,
}

fn balances(env: &Env, winner_account: &Address) -> Balances {
    Balances {
        pot_tokens: env.balance(&POT_ATA_ADDRESS),
        winner_tokens: env.balance(winner_account),
        pot_sol: env.lamports(&POT_ADDRESS),
        pot_account_sol: env.lamports(&POT_ATA_ADDRESS),
        state_sol: env.lamports(&STATE_ADDRESS),
        state_data: env.svm.get_account(&STATE_ADDRESS).unwrap().data,
    }
}

#[test]
fn inv02_after_rotation_the_old_key_fails_and_the_new_key_pays() {
    let (mut env, winner_account) = Env::ready(POT);
    env.fund(&new_key(), SOL);
    env.rotate(&new_key()).expect("rotated");
    env.set_time(window(DAY).0);

    assert_pot_error(
        &env.pay_as(&INITIAL_RESULT_KEY, DAY, &winner_account),
        PotError::NotResultKey,
    );
    assert_eq!(env.balance(&POT_ATA_ADDRESS), POT);

    env.pay_as(&new_key(), DAY, &winner_account)
        .expect("the new key pays");
    assert_eq!(env.balance(&winner_account), POT);
    assert_eq!(env.last_paid_day(), DAY);
}

#[test]
fn inv12_rotate_moves_no_balance_and_only_the_key_bytes() {
    let (mut env, winner_account) = Env::ready(POT);
    let before = balances(&env, &winner_account);
    env.rotate(&new_key()).expect("rotated");
    let after = balances(&env, &winner_account);

    assert_eq!(
        (after.pot_tokens, after.winner_tokens, after.pot_sol),
        (before.pot_tokens, before.winner_tokens, before.pot_sol)
    );
    assert_eq!(
        (after.pot_account_sol, after.state_sol),
        (before.pot_account_sol, before.state_sol)
    );
    assert_eq!(
        after.state_data[..RESULT_KEY_OFFSET],
        before.state_data[..RESULT_KEY_OFFSET]
    );
    assert_eq!(
        after.state_data[RESULT_KEY_OFFSET..],
        new_key().as_ref()[..]
    );
}

#[test]
fn inv12_rotate_signed_by_another_key_is_rejected() {
    let (mut env, _) = Env::ready(POT);
    for signer in [INITIAL_RESULT_KEY, actor("attacker")] {
        let result = env.send(&[rotate_instruction(&signer, true, &new_key())]);
        assert_pot_error(&result, PotError::NotColdKey);
    }
    let unsigned = env.send(&[rotate_instruction(&COLD_KEY, false, &new_key())]);
    assert_pot_error(&unsigned, PotError::ColdKeyNotSigner);
    assert_eq!(env.state().result_key, *INITIAL_RESULT_KEY.as_array());
}

#[test]
fn inv12_cold_key_cannot_pay() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    assert_pot_error(
        &env.pay_as(&COLD_KEY, DAY, &winner_account),
        PotError::NotResultKey,
    );
    assert_eq!(env.balance(&POT_ATA_ADDRESS), POT);
    assert_eq!(env.last_paid_day(), 0);
}

#[test]
fn inv12_rotate_refuses_the_cold_key_the_null_key_and_the_same_key() {
    let (mut env, _) = Env::ready(POT);
    assert_pot_error(&env.rotate(&COLD_KEY), PotError::ResultKeyIsColdKey);
    let null_key = rotate_instruction_with(
        &COLD_KEY,
        true,
        &Address::default(),
        &actor("co-signer"),
        true,
    );
    assert_pot_error(&env.send(&[null_key]), PotError::NullResultKey);
    assert_pot_error(
        &env.rotate(&INITIAL_RESULT_KEY),
        PotError::UnchangedResultKey,
    );
    assert_eq!(env.state().result_key, *INITIAL_RESULT_KEY.as_array());
}

#[test]
fn inv12_rotate_rejects_truncated_extra_or_missing_parts() {
    let (mut env, _) = Env::ready(POT);
    let mut truncated = rotate_instruction(&COLD_KEY, true, &new_key());
    truncated.data.pop();
    assert_pot_error(&env.send(&[truncated]), PotError::InvalidInstruction);
    let mut extra_byte = rotate_instruction(&COLD_KEY, true, &new_key());
    extra_byte.data.push(0);
    assert_pot_error(&env.send(&[extra_byte]), PotError::InvalidInstruction);
    let mut extra_account = rotate_instruction(&COLD_KEY, true, &new_key());
    extra_account
        .accounts
        .push(solana_instruction::AccountMeta::new_readonly(
            actor("extra"),
            false,
        ));
    assert_pot_error(&env.send(&[extra_account]), PotError::WrongAccountCount);
    assert_eq!(env.state().result_key, *INITIAL_RESULT_KEY.as_array());
}

#[test]
fn inv12_a_day_paid_before_a_rotation_stays_paid() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    env.pay(DAY, &winner_account).expect("paid");
    env.rotate(&new_key()).expect("rotated");
    env.donate("late-donor", 10).unwrap();
    env.fund(&new_key(), SOL);
    assert_pot_error(
        &env.pay_as(&new_key(), DAY, &winner_account),
        PotError::DayAlreadyPaid,
    );
    assert_eq!(env.last_paid_day(), DAY);
}

#[test]
fn inv12_rotate_without_the_new_key_signature_is_rejected() {
    let (mut env, _) = Env::ready(POT);
    let unsigned = rotate_instruction_with(&COLD_KEY, true, &new_key(), &new_key(), false);
    assert_pot_error(&env.send(&[unsigned]), PotError::NewResultKeyNotSigner);
    assert_eq!(env.state().result_key, *INITIAL_RESULT_KEY.as_array());
}

#[test]
fn inv12_rotate_to_a_key_other_than_the_co_signer_is_rejected() {
    let (mut env, _) = Env::ready(POT);
    let other = rotate_instruction_with(&COLD_KEY, true, &new_key(), &actor("other"), true);
    assert_pot_error(&env.send(&[other]), PotError::NewResultKeyMismatch);
    assert_eq!(env.state().result_key, *INITIAL_RESULT_KEY.as_array());
}
