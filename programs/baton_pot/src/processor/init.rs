//! `init()`: anyone creates `State` once. No parameter. `State` starts at day 0
//! with the engraved initial result key.
//!
//! Accounts: `[payer (signer, writable), state (writable), system_program]`.

use pinocchio::{
    cpi::{Seed, Signer},
    AccountView, ProgramResult,
};
use pinocchio_system::instructions::{Allocate, Assign, CreateAccount, Transfer};

use crate::{
    constants::{ID, INITIAL_RESULT_KEY, STATE_ADDRESS, STATE_BUMP, STATE_SEED, SYSTEM_PROGRAM_ID},
    error::PotError,
    state::{encode, PotState, STATE_LEN},
};

pub fn process(accounts: &[AccountView], rent_exempt_lamports: u64) -> ProgramResult {
    let [payer, state, system_program] = accounts else {
        return Err(PotError::WrongAccountCount.into());
    };
    if state.address() != &STATE_ADDRESS {
        return Err(PotError::WrongState.into());
    }
    if system_program.address() != &SYSTEM_PROGRAM_ID {
        return Err(PotError::WrongSystemProgram.into());
    }
    if !payer.is_signer() {
        return Err(PotError::PayerNotSigner.into());
    }
    if !state.owned_by(&SYSTEM_PROGRAM_ID) || !state.is_data_empty() {
        return Err(PotError::AlreadyInitialized.into());
    }

    create_state_account(payer, state, rent_exempt_lamports)?;

    let mut data = state.try_borrow_mut()?;
    if data.len() != STATE_LEN || !state.owned_by(&ID) {
        return Err(PotError::WrongState.into());
    }
    data.copy_from_slice(&encode(&initial_state()));
    Ok(())
}

/// Day 0 is never payable. The result key starts as the engraved one.
pub fn initial_state() -> PotState {
    PotState::initial(*INITIAL_RESULT_KEY.as_array())
}

/// Creates `State` even if someone sent lamports to its address beforehand,
/// which would make a plain `CreateAccount` fail forever.
fn create_state_account(
    payer: &AccountView,
    state: &AccountView,
    rent_exempt_lamports: u64,
) -> ProgramResult {
    let bump = [STATE_BUMP];
    let seeds = [Seed::from(STATE_SEED), Seed::from(&bump)];
    let signer = [Signer::from(&seeds)];

    let current_lamports = state.lamports();
    if current_lamports == 0 {
        return CreateAccount {
            from: payer,
            to: state,
            lamports: rent_exempt_lamports,
            space: STATE_LEN as u64,
            owner: &ID,
        }
        .invoke_signed(&signer);
    }

    let missing_lamports = rent_exempt_lamports.saturating_sub(current_lamports);
    if missing_lamports > 0 {
        Transfer {
            from: payer,
            to: state,
            lamports: missing_lamports,
        }
        .invoke()?;
    }
    Allocate {
        account: state,
        space: STATE_LEN as u64,
    }
    .invoke_signed(&signer)?;
    Assign {
        account: state,
        owner: &ID,
    }
    .invoke_signed(&signer)
}
