//! Invariants 1, 2, 10 and 11 of docs/architecture.md §4, E6 and duplicated or
//! read-only accounts, under LiteSVM with the real Token-2022 program and mint.

use baton_pot::{constants::*, error::PotError, instruction::PAY_DISCRIMINATOR};
use baton_pot_tests_svm::*;
use solana_instruction::AccountMeta;
use spl_token_2022_interface::instruction::transfer_checked;

const POT: u64 = 7_000_000;

fn ready_and_open() -> (Env, solana_address::Address) {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    (env, winner_account)
}

fn assert_untouched(env: &Env, winner_account: &solana_address::Address) {
    assert_eq!(env.balance(&POT_ATA_ADDRESS), POT);
    assert_eq!(env.balance(winner_account), 0);
    assert_eq!(env.last_paid_day(), 0);
}

// Invariant 1: only the engraved mint leaves the pot, and only through `pay`.

#[test]
fn inv01_fake_mint_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let fake_mint = actor("fake-mint");
    env.svm
        .set_account(fake_mint, mint::load_real_mint().account)
        .unwrap();
    let accounts = PayAccounts {
        mint: fake_mint,
        ..PayAccounts::to(winner_account)
    };
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::WrongMint);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv01_classic_token_program_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let accounts = PayAccounts {
        token_program: TOKEN_CLASSIC,
        ..PayAccounts::to(winner_account)
    };
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::WrongTokenProgram);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv01_another_source_account_is_rejected_even_if_pot_owns_it() {
    let (mut env, winner_account) = ready_and_open();
    let other_source = actor("second-account-of-pot");
    let copy = env.svm.get_account(&POT_ATA_ADDRESS).unwrap();
    env.svm.set_account(other_source, copy).unwrap();
    let accounts = PayAccounts {
        pot_token_account: other_source,
        ..PayAccounts::to(winner_account)
    };
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::WrongPotTokenAccount);
    assert_eq!(env.balance(&other_source), POT);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv01_no_other_instruction_moves_tokens() {
    let (mut env, winner_account) = ready_and_open();
    for discriminator in (0..=u8::MAX).filter(|d| *d != PAY_DISCRIMINATOR) {
        let mut instruction = PayAccounts::to(winner_account).instruction(DAY, MEMO);
        instruction.data[0] = discriminator;
        assert!(
            env.send(&[instruction]).is_err(),
            "discriminator {discriminator}"
        );
    }
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv01_token_2022_refuses_a_transfer_not_signed_by_the_pot() {
    // With signature checks off the harness could mark the pot PDA as a signer,
    // which no real transaction can do. The meaningful check is that any other
    // authority is refused by Token-2022 itself.
    let (mut env, winner_account) = ready_and_open();
    let attacker = actor("attacker");
    let theft = transfer_checked(
        &TOKEN_2022_PROGRAM_ID,
        &POT_ATA_ADDRESS,
        &MINT,
        &winner_account,
        &attacker,
        &[],
        POT,
        MINT_DECIMALS,
    )
    .unwrap();
    assert!(env.send(&[theft]).is_err());
    assert_untouched(&env, &winner_account);
}

// Invariant 2: only the result key triggers `pay`.

#[test]
fn inv02_result_key_without_signature_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let accounts = PayAccounts {
        result_key_signs: false,
        ..PayAccounts::to(winner_account)
    };
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::ResultKeyNotSigner);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv02_another_signing_key_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let accounts = PayAccounts {
        result_key: actor("attacker"),
        ..PayAccounts::to(winner_account)
    };
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::NotResultKey);
    assert_untouched(&env, &winner_account);
}

// Invariant 10: State, Pot or the pot account replaced by another account.

#[test]
fn inv10_substituted_state_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let fake_state = actor("fake-state");
    let copy = env.svm.get_account(&STATE_ADDRESS).unwrap();
    env.svm.set_account(fake_state, copy).unwrap();
    let accounts = PayAccounts {
        state: fake_state,
        ..PayAccounts::to(winner_account)
    };
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::WrongState);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv10_substituted_pot_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let accounts = PayAccounts {
        pot: actor("fake-pot"),
        ..PayAccounts::to(winner_account)
    };
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::WrongPot);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv10_token_account_of_another_owner_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let attacker_account = env.create_ata(&actor("attacker"));
    env.set_balance(&attacker_account, 1);
    let accounts = PayAccounts {
        pot_token_account: attacker_account,
        ..PayAccounts::to(winner_account)
    };
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::WrongPotTokenAccount);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv10_pot_as_destination_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let result = env.pay(DAY, &POT_ATA_ADDRESS);
    assert_pot_error(&result, PotError::DestinationIsPot);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv10_another_memo_program_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let accounts = PayAccounts {
        memo_program: MEMO_V1,
        ..PayAccounts::to(winner_account)
    };
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::WrongMemoProgram);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv10_copy_of_the_program_at_another_address_refuses_to_run() {
    let (mut env, winner_account) = ready_and_open();
    let copy = actor("program-copy");
    env.svm
        .add_program(copy, &std::fs::read(program_so()).unwrap())
        .unwrap();
    let mut instruction = PayAccounts::to(winner_account).instruction(DAY, MEMO);
    instruction.program_id = copy;
    assert_pot_error(&env.send(&[instruction]), PotError::WrongProgramId);
    assert_untouched(&env, &winner_account);
}

#[test]
fn inv10_missing_or_extra_accounts_are_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let mut missing = PayAccounts::to(winner_account).instruction(DAY, MEMO);
    missing.accounts.pop();
    assert_pot_error(&env.send(&[missing]), PotError::WrongAccountCount);
    let mut extra = PayAccounts::to(winner_account).instruction(DAY, MEMO);
    extra
        .accounts
        .push(AccountMeta::new_readonly(actor("extra"), false));
    assert_pot_error(&env.send(&[extra]), PotError::WrongAccountCount);
    assert_untouched(&env, &winner_account);
}

// Invariant 11: no instruction requires the player's or the winner's signature.

#[test]
fn inv11_winner_never_signs() {
    let (mut env, winner_account) = ready_and_open();
    let transaction = env.transaction(&[PayAccounts::to(winner_account).instruction(DAY, MEMO)]);
    let signer_count = usize::from(transaction.message.header.num_required_signatures);
    assert_eq!(
        &transaction.message.account_keys[..signer_count],
        &[payer(), INITIAL_RESULT_KEY]
    );
    assert!(!transaction.message.account_keys.contains(&actor("winner")));
    env.svm
        .send_transaction(transaction)
        .expect("paid without the winner");
    assert_eq!(env.balance(&winner_account), POT);

    let init = env.transaction(&[init_instruction(&payer())]);
    let init_signers = usize::from(init.message.header.num_required_signatures);
    assert_eq!(&init.message.account_keys[..init_signers], &[payer()]);
}

// E6 and the destination: a Token-2022 account of the mint the pot does not hold.

#[test]
fn e6_token_account_held_by_the_pot_is_rejected_as_destination() {
    let (mut env, winner_account) = ready_and_open();
    let second = actor("second-account-of-pot");
    let mut copy = env.svm.get_account(&POT_ATA_ADDRESS).unwrap();
    copy.data[64..72].copy_from_slice(&0u64.to_le_bytes());
    env.svm.set_account(second, copy).unwrap();
    assert_pot_error(&env.pay(DAY, &second), PotError::DestinationIsPot);
    assert_untouched(&env, &winner_account);
}

#[test]
fn destination_that_is_not_a_token_account_of_the_mint_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let wallet = actor("winner");
    env.fund(&wallet, SOL);
    for destination in [wallet, STATE_ADDRESS, POT_ADDRESS, MINT, INITIAL_RESULT_KEY] {
        assert_pot_error(&env.pay(DAY, &destination), PotError::WrongDestination);
    }
    assert_untouched(&env, &winner_account);
}

// Accounts passed twice, and writable flags that only the runtime enforces.

#[test]
fn state_passed_again_as_destination_is_rejected() {
    let (mut env, winner_account) = ready_and_open();
    let accounts = PayAccounts::to(STATE_ADDRESS);
    let result = env.send(&[accounts.instruction(DAY, MEMO)]);
    assert_pot_error(&result, PotError::WrongDestination);
    assert_untouched(&env, &winner_account);
}

#[test]
fn read_only_pot_account_or_destination_fails_in_the_runtime() {
    let (mut env, winner_account) = ready_and_open();
    for index in [3, 4] {
        let mut instruction = PayAccounts::to(winner_account).instruction(DAY, MEMO);
        instruction.accounts[index].is_writable = false;
        assert!(
            env.send(&[instruction]).is_err(),
            "account {index} read-only"
        );
    }
    assert_untouched(&env, &winner_account);
}
