//! Invariants 6, 7 and 8 of docs/architecture.md §4: the whole balance, the memo
//! before the transfer, and a pot account that never closes nor loses SOL.

use baton_pot::{constants::*, error::PotError};
use baton_pot_tests_svm::*;
use solana_address::Address;
use spl_token_2022_interface::instruction::{close_account, transfer_checked};

const POT: u64 = 4_200_000;
const LATE_DONATION: u64 = 1_234_567;

// Invariant 6: the amount paid equals the balance at payment time.

#[test]
fn inv06_pays_the_whole_balance_including_donations_made_in_the_window() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0 + 60);
    env.donate("late-donor", LATE_DONATION).unwrap();
    env.donate("donor", 1).unwrap();

    env.pay(DAY, &winner_account).expect("paid");
    assert_eq!(env.balance(&winner_account), POT + LATE_DONATION + 1);
    assert_eq!(env.balance(&POT_ATA_ADDRESS), 0);
}

#[test]
fn inv06_empty_pot_is_refused_and_the_day_stays_payable() {
    let (mut env, winner_account) = Env::ready(0);
    env.set_time(window(DAY).0);
    assert_pot_error(&env.pay(DAY, &winner_account), PotError::EmptyPot);
    assert_eq!(env.last_paid_day(), 0);

    env.donate("donor", LATE_DONATION).unwrap();
    env.pay(DAY, &winner_account).expect("paid once funded");
    assert_eq!(env.balance(&winner_account), LATE_DONATION);
}

// Invariant 7: the memo precedes the transfer.

#[test]
fn inv07_destination_requiring_memos_receives_the_payment() {
    let (mut env, winner_account) = Env::ready(POT);
    env.require_memos(&winner_account, &actor("winner"));

    let donor_account = env.create_ata(&actor("control-donor"));
    env.set_balance(&donor_account, 10);
    let without_memo = transfer_checked(
        &TOKEN_2022_PROGRAM_ID,
        &donor_account,
        &MINT,
        &winner_account,
        &actor("control-donor"),
        &[],
        10,
        MINT_DECIMALS,
    )
    .unwrap();
    assert!(
        env.send(&[without_memo]).is_err(),
        "MemoTransfer must be active"
    );

    env.set_time(window(DAY).0);
    env.pay(DAY, &winner_account)
        .expect("paid despite MemoTransfer");
    assert_eq!(env.balance(&winner_account), POT);
}

#[test]
fn inv07_memo_cpi_comes_right_before_the_transfer_cpi() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    let transaction = env.transaction(&[PayAccounts::to(winner_account).instruction(DAY, MEMO)]);
    let keys = transaction.message.account_keys.clone();
    let meta = env.svm.send_transaction(transaction).expect("paid");

    let inner = &meta.inner_instructions[0];
    let programs: Vec<Address> = inner
        .iter()
        .map(|cpi| keys[usize::from(cpi.instruction.program_id_index)])
        .collect();
    assert_eq!(programs, vec![MEMO_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]);
    assert_eq!(inner[0].instruction.data, MEMO);
    assert_eq!(inner[1].instruction.data[0], 12, "transfer_checked");
    assert!(inner.iter().all(|cpi| cpi.stack_height == 2));
}

#[test]
fn inv07_invalid_utf8_memo_reverts_everything() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    let instruction = PayAccounts::to(winner_account).instruction(DAY, &[0xff, 0xfe, 0xfd]);
    assert!(env.send(&[instruction]).is_err());
    assert_eq!(env.balance(&POT_ATA_ADDRESS), POT);
    assert_eq!(env.last_paid_day(), 0);
}

// Invariant 8: the pot account always exists; the SOL of `Pot` never moves.

fn assert_pot_intact(env: &Env, pot_account_lamports: u64) {
    let account = env
        .svm
        .get_account(&POT_ATA_ADDRESS)
        .expect("pot account exists");
    assert_eq!(account.owner, TOKEN_2022_PROGRAM_ID);
    assert_eq!(account.data.len(), 170, "base + type + ImmutableOwner");
    assert_eq!(account.lamports, pot_account_lamports);
    assert_eq!(env.lamports(&POT_ADDRESS), POT_SOL);
}

#[test]
fn inv08_pot_account_and_pot_sol_survive_a_full_sequence() {
    let (mut env, winner_account) = Env::ready(POT);
    let rent = env.lamports(&POT_ATA_ADDRESS);
    assert_pot_intact(&env, rent);

    let attacker = actor("attacker");
    let close = close_account(
        &TOKEN_2022_PROGRAM_ID,
        &POT_ATA_ADDRESS,
        &attacker,
        &attacker,
        &[],
    )
    .unwrap();
    assert!(env.send(&[close]).is_err());
    assert_pot_intact(&env, rent);

    let _ = env.pay(DAY, &winner_account);
    assert_pot_intact(&env, rent);
    env.set_time(window(DAY).0);
    env.pay(DAY, &winner_account).unwrap();
    assert_pot_intact(&env, rent);
    let _ = env.pay(DAY, &winner_account);
    let _ = env.init();
    assert_pot_intact(&env, rent);

    env.set_time(window(DAY + 1).0);
    assert_pot_error(&env.pay(DAY + 1, &winner_account), PotError::EmptyPot);
    env.donate("donor", 5).unwrap();
    env.pay(DAY + 1, &winner_account).unwrap();
    assert_pot_intact(&env, rent);
    assert_eq!(env.balance(&POT_ATA_ADDRESS), 0);
}

#[test]
fn inv08_pot_sol_stays_even_when_pot_is_passed_writable() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    let mut instruction = PayAccounts::to(winner_account).instruction(DAY, MEMO);
    instruction.accounts[2].is_writable = true;
    env.send(&[instruction]).expect("paid");
    assert_eq!(env.lamports(&POT_ADDRESS), POT_SOL);
}
