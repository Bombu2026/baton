//! `pay(day, memo)`: the current result key pays the whole pot for `day`, once.
//!
//! Accounts, all checked against constants except `destination`:
//! `[result_key (signer), state (writable), pot, pot_token_account (writable),
//!   destination (writable), mint, token_2022_program, memo_program]`.
//!
//! The result key is the one stored in `State`, never a constant. The
//! destination must be a Token-2022 account of the mint that `Pot` does not
//! hold. The memo CPI runs right before `transfer_checked` so that a
//! destination with the `MemoTransfer` extension still accepts the payment.

use pinocchio::{
    cpi::{invoke, invoke_signed, Seed, Signer},
    error::ProgramError,
    instruction::{InstructionAccount, InstructionView},
    AccountView, ProgramResult,
};

use crate::{
    constants::{
        MEMO_PROGRAM_ID, MINT, MINT_DECIMALS, POT_ADDRESS, POT_ATA_ADDRESS, POT_BUMP, POT_SEED,
        TOKEN_2022_PROGRAM_ID,
    },
    error::PotError,
    logic::check_payable,
    processor::state_account,
    state::PotState,
    token::{read_token_account, transfer_checked_data},
};

/// Returns the amount sent, which is the whole balance of the pot.
pub fn process(
    accounts: &[AccountView],
    day: u64,
    memo: &[u8],
    now: i64,
) -> Result<u64, ProgramError> {
    let [result_key, state, pot, pot_token_account, destination, mint, token_program, memo_program] =
        accounts
    else {
        return Err(PotError::WrongAccountCount.into());
    };

    check_fixed_accounts(pot, pot_token_account, mint, token_program, memo_program)?;
    let current = state_account::load(state)?;
    check_result_key(result_key, &current)?;
    check_destination(destination)?;
    check_payable(day, current.last_paid_day, now).map_err(PotError::from)?;
    let amount = read_pot_balance(pot_token_account)?;
    if amount == 0 {
        return Err(PotError::EmptyPot.into());
    }

    state_account::store(state, &current.with_paid_day(day))?;

    emit_memo(memo)?;
    transfer_whole_pot(pot_token_account, mint, destination, pot, amount)?;
    Ok(amount)
}

fn check_fixed_accounts(
    pot: &AccountView,
    pot_token_account: &AccountView,
    mint: &AccountView,
    token_program: &AccountView,
    memo_program: &AccountView,
) -> ProgramResult {
    let expectations = [
        (pot, &POT_ADDRESS, PotError::WrongPot),
        (
            pot_token_account,
            &POT_ATA_ADDRESS,
            PotError::WrongPotTokenAccount,
        ),
        (mint, &MINT, PotError::WrongMint),
        (
            token_program,
            &TOKEN_2022_PROGRAM_ID,
            PotError::WrongTokenProgram,
        ),
        (memo_program, &MEMO_PROGRAM_ID, PotError::WrongMemoProgram),
    ];
    for (account, expected, error) in expectations {
        if account.address() != expected {
            return Err(error.into());
        }
    }
    if !mint.owned_by(&TOKEN_2022_PROGRAM_ID) {
        return Err(PotError::WrongMint.into());
    }
    Ok(())
}

fn check_result_key(result_key: &AccountView, current: &PotState) -> ProgramResult {
    if result_key.address().as_array() != &current.result_key {
        return Err(PotError::NotResultKey.into());
    }
    if !result_key.is_signer() {
        return Err(PotError::ResultKeyNotSigner.into());
    }
    Ok(())
}

fn check_destination(destination: &AccountView) -> ProgramResult {
    if destination.address() == &POT_ATA_ADDRESS {
        return Err(PotError::DestinationIsPot.into());
    }
    if !destination.owned_by(&TOKEN_2022_PROGRAM_ID) {
        return Err(PotError::WrongDestination.into());
    }
    let data = destination.try_borrow()?;
    let fields = read_token_account(&data).ok_or(PotError::WrongDestination)?;
    if &fields.mint != MINT.as_array() {
        return Err(PotError::WrongDestination.into());
    }
    if &fields.owner == POT_ADDRESS.as_array() {
        return Err(PotError::DestinationIsPot.into());
    }
    Ok(())
}

fn read_pot_balance(pot_token_account: &AccountView) -> Result<u64, ProgramError> {
    if !pot_token_account.owned_by(&TOKEN_2022_PROGRAM_ID) {
        return Err(PotError::WrongPotTokenAccount.into());
    }
    let data = pot_token_account.try_borrow()?;
    let fields = read_token_account(&data).ok_or(PotError::WrongPotTokenAccount)?;
    if &fields.mint != MINT.as_array() || &fields.owner != POT_ADDRESS.as_array() {
        return Err(PotError::WrongPotTokenAccount.into());
    }
    Ok(fields.amount)
}

fn emit_memo(memo: &[u8]) -> ProgramResult {
    let instruction = InstructionView {
        program_id: &MEMO_PROGRAM_ID,
        data: memo,
        accounts: &[],
    };
    invoke::<0>(&instruction, &[])
}

fn transfer_whole_pot(
    pot_token_account: &AccountView,
    mint: &AccountView,
    destination: &AccountView,
    pot: &AccountView,
    amount: u64,
) -> ProgramResult {
    let instruction_accounts = [
        InstructionAccount::writable(pot_token_account.address()),
        InstructionAccount::readonly(mint.address()),
        InstructionAccount::writable(destination.address()),
        InstructionAccount::readonly_signer(pot.address()),
    ];
    let data = transfer_checked_data(amount, MINT_DECIMALS);
    let instruction = InstructionView {
        program_id: &TOKEN_2022_PROGRAM_ID,
        data: &data,
        accounts: &instruction_accounts,
    };
    let bump = [POT_BUMP];
    let seeds = [Seed::from(POT_SEED), Seed::from(&bump)];
    invoke_signed(
        &instruction,
        &[pot_token_account, mint, destination, pot],
        &[Signer::from(&seeds)],
    )
}
