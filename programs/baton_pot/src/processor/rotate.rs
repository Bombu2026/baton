//! `rotate(new_result_key)`: the cold key replaces the result key in `State`.
//! The new result key co-signs, which proves someone holds it. `rotate` moves
//! no token and no lamport, and it cannot pay.
//!
//! Accounts: `[cold_key (signer), state (writable), new_result_key (signer)]`.
//! The key in the data must be the address of the third account.

use pinocchio::{AccountView, ProgramResult};

use crate::{
    constants::COLD_KEY, error::PotError, logic::check_rotation, processor::state_account,
};

pub fn process(accounts: &[AccountView], new_result_key: &[u8; 32]) -> ProgramResult {
    let [cold_key, state, co_signer] = accounts else {
        return Err(PotError::WrongAccountCount.into());
    };
    if cold_key.address() != &COLD_KEY {
        return Err(PotError::NotColdKey.into());
    }
    if !cold_key.is_signer() {
        return Err(PotError::ColdKeyNotSigner.into());
    }
    let current = state_account::load(state)?;
    check_rotation(new_result_key, &current.result_key, COLD_KEY.as_array())
        .map_err(PotError::from)?;
    if co_signer.address().as_array() != new_result_key {
        return Err(PotError::NewResultKeyMismatch.into());
    }
    if !co_signer.is_signer() {
        return Err(PotError::NewResultKeyNotSigner.into());
    }
    state_account::store(state, &current.with_result_key(*new_result_key))
}
