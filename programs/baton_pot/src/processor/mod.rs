//! Instruction dispatch. Sysvars are read here so that the processors take
//! plain values and can be exercised off-chain.

pub mod init;
pub mod pay;
pub mod rotate;
mod state_account;

use pinocchio::{
    sysvars::{clock::Clock, rent::Rent, Sysvar},
    AccountView, Address, ProgramResult,
};

use crate::{
    constants::ID,
    error::PotError,
    instruction::{parse, PotInstruction},
    state::STATE_LEN,
};

pub fn process_instruction(
    program_id: &Address,
    accounts: &[AccountView],
    data: &[u8],
) -> ProgramResult {
    if program_id != &ID {
        return Err(PotError::WrongProgramId.into());
    }
    match parse(data).ok_or(PotError::InvalidInstruction)? {
        PotInstruction::Init => {
            let rent_exempt_lamports = Rent::get()?.try_minimum_balance(STATE_LEN)?;
            init::process(accounts, rent_exempt_lamports)
        }
        PotInstruction::Pay { day, memo } => {
            let now = Clock::get()?.unix_timestamp;
            pay::process(accounts, day, memo, now).map(|_| ())
        }
        PotInstruction::Rotate { new_result_key } => rotate::process(accounts, &new_result_key),
    }
}
