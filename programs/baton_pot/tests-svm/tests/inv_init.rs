//! Invariant 9 of docs/architecture.md §4: `init` takes no parameter and runs once.

use baton_pot::{constants::*, error::PotError, processor::init::initial_state, state};
use baton_pot_tests_svm::*;
use solana_instruction::AccountMeta;

#[test]
fn inv09_init_creates_a_rent_exempt_state_at_day_zero() {
    let mut env = Env::new();
    env.init().expect("init");
    let account = env.svm.get_account(&STATE_ADDRESS).expect("state");
    assert_eq!(account.owner, ID);
    assert_eq!(account.data, state::encode(&initial_state()));
    assert_eq!(env.state().result_key, *INITIAL_RESULT_KEY.as_array());
    assert!(account.lamports >= env.svm.minimum_balance_for_rent_exemption(state::STATE_LEN));
}

#[test]
fn inv09_init_rejects_any_parameter() {
    let mut env = Env::new();
    let mut instruction = init_instruction(&payer());
    instruction.data.push(1);
    assert_pot_error(&env.send(&[instruction]), PotError::InvalidInstruction);
    assert!(env.svm.get_account(&STATE_ADDRESS).is_none());
}

#[test]
fn inv09_second_init_fails_and_keeps_the_last_paid_day() {
    let (mut env, winner_account) = Env::ready(100);
    env.set_time(window(DAY).0);
    env.pay(DAY, &winner_account).unwrap();

    let other_payer = actor("other-payer");
    env.fund(&other_payer, SOL);
    let mut instruction = init_instruction(&payer());
    instruction.accounts[0] = AccountMeta::new(other_payer, true);
    assert_pot_error(&env.send(&[instruction]), PotError::AlreadyInitialized);
    assert_pot_error(&env.init(), PotError::AlreadyInitialized);
    assert_eq!(env.last_paid_day(), DAY);
}

#[test]
fn inv09_lamports_sent_to_the_state_address_do_not_block_init() {
    let mut env = Env::new();
    env.fund(&STATE_ADDRESS, 1);
    env.init().expect("init despite prefunding");
    let account = env.svm.get_account(&STATE_ADDRESS).unwrap();
    assert_eq!(account.owner, ID);
    assert_eq!(account.data, state::encode(&initial_state()));
    assert!(account.lamports >= env.svm.minimum_balance_for_rent_exemption(state::STATE_LEN));
}

#[test]
fn inv09_init_with_a_substituted_state_is_rejected() {
    let mut env = Env::new();
    let mut instruction = init_instruction(&payer());
    instruction.accounts[1] = AccountMeta::new(actor("fake-state"), false);
    assert_pot_error(&env.send(&[instruction]), PotError::WrongState);
}

#[test]
fn inv09_pay_before_init_is_rejected() {
    let mut env = Env::new();
    env.create_ata(&POT_ADDRESS);
    env.donate("donor", 100).unwrap();
    let winner_account = env.create_ata(&actor("winner"));
    env.set_time(window(DAY).0);
    assert_pot_error(&env.pay(DAY, &winner_account), PotError::WrongState);
    assert_eq!(env.balance(&POT_ATA_ADDRESS), 100);
}

#[test]
fn inv09_rotate_before_init_is_rejected() {
    let mut env = Env::new();
    assert_pot_error(&env.rotate(&actor("new-result-key")), PotError::WrongState);
    assert!(env.svm.get_account(&STATE_ADDRESS).is_none());
}

#[test]
fn inv09_init_with_a_read_only_state_fails_in_the_runtime() {
    let mut env = Env::new();
    let mut instruction = init_instruction(&payer());
    instruction.accounts[1].is_writable = false;
    assert!(env.send(&[instruction]).is_err());
    assert!(env.svm.get_account(&STATE_ADDRESS).is_none());
}
