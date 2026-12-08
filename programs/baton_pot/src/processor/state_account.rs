//! Reads and writes the `State` account for `pay` and `rotate`.

use pinocchio::{error::ProgramError, AccountView, ProgramResult};

use crate::{
    constants::{ID, STATE_ADDRESS},
    error::PotError,
    state::{decode, encode, PotState},
};

/// The engraved `State`, owned by this program, writable and well formed.
pub fn load(state: &AccountView) -> Result<PotState, ProgramError> {
    if state.address() != &STATE_ADDRESS || !state.owned_by(&ID) {
        return Err(PotError::WrongState.into());
    }
    if !state.is_writable() {
        return Err(PotError::StateNotWritable.into());
    }
    let data = state.try_borrow()?;
    decode(&data).ok_or_else(|| PotError::WrongState.into())
}

pub fn store(state: &AccountView, value: &PotState) -> ProgramResult {
    state.try_borrow_mut()?.copy_from_slice(&encode(value));
    Ok(())
}
