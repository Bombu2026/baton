//! Off-chain harness shared by the native tests.
//!
//! Accounts are laid out in memory exactly as the SBF loader serializes them,
//! then handed to the processors as `AccountView`s. A duplicated account is a
//! second view of the same memory, as the Pinocchio entrypoint does on-chain.
//! Off-chain, Pinocchio turns every CPI into a no-op that still checks the
//! account list, so these tests cover every check and every state write, but
//! not the token movement. `tests-svm` covers the token movement under LiteSVM.

#![allow(dead_code, unused_imports)]

pub use baton_pot::{
    constants::*,
    error::PotError,
    logic::payout_window,
    processor::{init, pay, process_instruction, rotate},
    state::{self, PotState, STATE_LEN},
};
use pinocchio::{
    account::{RuntimeAccount, NOT_BORROWED},
    AccountView,
};
pub use pinocchio::{error::ProgramError, Address};

pub const DAY: u64 = 20_794; // 2026-12-07
pub const MEMO: &[u8] = b"baton day=20794 winner=W score=1234 list=abcd";
pub const POT_BALANCE: u64 = 5_000_000;
pub const TOKEN_CLASSIC: Address =
    Address::from_str_const("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
pub const MEMO_V1: Address = Address::from_str_const("Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo");
pub const MINT_ACCOUNT_LEN: usize = 364;
pub const STATE_INDEX: usize = 1;
pub const DESTINATION_INDEX: usize = 4;

pub fn label(name: &str) -> Address {
    let mut bytes = [0u8; 32];
    bytes[..name.len()].copy_from_slice(name.as_bytes());
    Address::new_from_array(bytes)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Spec {
    pub address: Address,
    pub owner: Address,
    pub lamports: u64,
    pub data: Vec<u8>,
    pub signer: bool,
    pub writable: bool,
}

impl Spec {
    pub fn new(address: Address, owner: Address) -> Self {
        Spec {
            address,
            owner,
            lamports: 1_000_000,
            data: Vec::new(),
            signer: false,
            writable: false,
        }
    }
    pub fn signer(self) -> Self {
        Spec {
            signer: true,
            ..self
        }
    }
    pub fn writable(self) -> Self {
        Spec {
            writable: true,
            ..self
        }
    }
    pub fn data(self, data: Vec<u8>) -> Self {
        Spec { data, ..self }
    }
}

/// One serialized account: the runtime header followed by its data, 8-byte aligned.
struct Slot {
    words: Vec<u64>,
}

impl Slot {
    fn new(spec: &Spec) -> Self {
        let header = core::mem::size_of::<RuntimeAccount>();
        let mut words = vec![0u64; (header + spec.data.len()).div_ceil(8) + 1];
        let base = words.as_mut_ptr() as *mut u8;
        let account = RuntimeAccount {
            borrow_state: NOT_BORROWED,
            is_signer: spec.signer as u8,
            is_writable: spec.writable as u8,
            executable: 0,
            resize_delta: 0,
            address: spec.address.clone(),
            owner: spec.owner.clone(),
            lamports: spec.lamports,
            data_len: spec.data.len() as u64,
        };
        // SAFETY: `words` is 8-byte aligned and large enough for the header and data.
        unsafe {
            (base as *mut RuntimeAccount).write(account);
            base.add(header)
                .copy_from_nonoverlapping(spec.data.as_ptr(), spec.data.len());
        }
        Slot { words }
    }

    fn view(&mut self) -> AccountView {
        // SAFETY: the slot outlives every view taken from it in these tests.
        unsafe { AccountView::new_unchecked(self.words.as_mut_ptr() as *mut RuntimeAccount) }
    }

    fn snapshot(&self) -> Spec {
        let header = core::mem::size_of::<RuntimeAccount>();
        // SAFETY: the header was written in `new` and data follows it.
        unsafe {
            let account = &*(self.words.as_ptr() as *const RuntimeAccount);
            let base = self.words.as_ptr() as *const u8;
            Spec {
                address: account.address.clone(),
                owner: account.owner.clone(),
                lamports: account.lamports,
                data: core::slice::from_raw_parts(base.add(header), account.data_len as usize)
                    .to_vec(),
                signer: account.is_signer != 0,
                writable: account.is_writable != 0,
            }
        }
    }
}

/// The result of a run and every distinct account as it stands afterwards.
pub struct Outcome<T> {
    pub result: Result<T, ProgramError>,
    pub accounts: Vec<Spec>,
}

impl<T> Outcome<T> {
    pub fn state(&self) -> PotState {
        state::decode(&self.accounts[STATE_INDEX].data).expect("state layout")
    }
}

pub fn run<T>(
    specs: &[Spec],
    call: impl FnOnce(&[AccountView]) -> Result<T, ProgramError>,
) -> Outcome<T> {
    let identity: Vec<usize> = (0..specs.len()).collect();
    run_layout(specs, &identity, call)
}

/// Runs with `layout[i]` naming the spec seen at position `i`. A spec named
/// twice is the same account passed twice.
pub fn run_layout<T>(
    specs: &[Spec],
    layout: &[usize],
    call: impl FnOnce(&[AccountView]) -> Result<T, ProgramError>,
) -> Outcome<T> {
    let mut slots: Vec<Slot> = specs.iter().map(Slot::new).collect();
    let views: Vec<AccountView> = layout.iter().map(|&i| slots[i].view()).collect();
    let result = call(&views);
    Outcome {
        result,
        accounts: slots.iter().map(Slot::snapshot).collect(),
    }
}

pub fn err<T>(error: PotError) -> Result<T, ProgramError> {
    Err(error.into())
}

pub fn token_account(mint: &Address, owner: &Address, amount: u64) -> Vec<u8> {
    let mut data = vec![0u8; 165];
    data[0..32].copy_from_slice(mint.as_ref());
    data[32..64].copy_from_slice(owner.as_ref());
    data[64..72].copy_from_slice(&amount.to_le_bytes());
    data[108] = 1; // initialized
    data.extend_from_slice(&[2, 7, 0, 0, 0]); // account type + ImmutableOwner
    data
}

pub fn state_data(last_paid_day: u64, result_key: &Address) -> Vec<u8> {
    state::encode(&PotState {
        last_paid_day,
        result_key: *result_key.as_array(),
    })
    .to_vec()
}

pub fn state_spec(data: Vec<u8>) -> Spec {
    Spec::new(STATE_ADDRESS, ID).writable().data(data)
}

pub fn winner_account() -> Spec {
    Spec::new(label("winner-ata"), TOKEN_2022_PROGRAM_ID)
        .writable()
        .data(token_account(&MINT, &label("winner"), 0))
}

/// `pay` accounts with `signer` as result key and `state` as the `State` data.
pub fn pay_specs_with(signer: &Address, state: Vec<u8>, pot_balance: u64) -> Vec<Spec> {
    vec![
        Spec::new(signer.clone(), SYSTEM_PROGRAM_ID)
            .signer()
            .writable(),
        state_spec(state),
        Spec::new(POT_ADDRESS, SYSTEM_PROGRAM_ID),
        Spec::new(POT_ATA_ADDRESS, TOKEN_2022_PROGRAM_ID)
            .writable()
            .data(token_account(&MINT, &POT_ADDRESS, pot_balance)),
        winner_account(),
        Spec::new(MINT, TOKEN_2022_PROGRAM_ID).data(vec![0; MINT_ACCOUNT_LEN]),
        Spec::new(TOKEN_2022_PROGRAM_ID, label("loader")),
        Spec::new(MEMO_PROGRAM_ID, label("loader")),
    ]
}

pub fn pay_specs(last_paid: u64, pot_balance: u64) -> Vec<Spec> {
    pay_specs_with(
        &INITIAL_RESULT_KEY,
        state_data(last_paid, &INITIAL_RESULT_KEY),
        pot_balance,
    )
}

/// `rotate` accounts: the cold key, `State`, then `co_signer` signing as the
/// new result key.
pub fn rotate_specs(state: Vec<u8>, co_signer: &Address) -> Vec<Spec> {
    vec![
        Spec::new(COLD_KEY, SYSTEM_PROGRAM_ID).signer(),
        state_spec(state),
        Spec::new(co_signer.clone(), SYSTEM_PROGRAM_ID).signer(),
    ]
}

pub const NEW_KEY_INDEX: usize = 2;

pub fn init_specs() -> Vec<Spec> {
    vec![
        Spec::new(label("payer"), SYSTEM_PROGRAM_ID)
            .signer()
            .writable(),
        Spec {
            lamports: 0,
            ..Spec::new(STATE_ADDRESS, SYSTEM_PROGRAM_ID).writable()
        },
        Spec::new(SYSTEM_PROGRAM_ID, label("native-loader")),
    ]
}

pub fn with(specs: &[Spec], index: usize, spec: Spec) -> Vec<Spec> {
    specs
        .iter()
        .enumerate()
        .map(|(i, s)| if i == index { spec.clone() } else { s.clone() })
        .collect()
}

pub fn open() -> i64 {
    payout_window(DAY).unwrap().0
}

pub fn end() -> i64 {
    payout_window(DAY).unwrap().1
}

pub fn pay_at(specs: &[Spec], day: u64, now: i64) -> Outcome<u64> {
    run(specs, |accounts| pay::process(accounts, day, MEMO, now))
}

pub fn rotate_to(specs: &[Spec], new_result_key: &Address) -> Outcome<()> {
    run(specs, |accounts| {
        rotate::process(accounts, new_result_key.as_array())
    })
}

pub fn rotate_data(new_result_key: &[u8]) -> Vec<u8> {
    [
        &[baton_pot::instruction::ROTATE_DISCRIMINATOR][..],
        new_result_key,
    ]
    .concat()
}

pub fn init_with(specs: &[Spec]) -> Result<(), ProgramError> {
    run(specs, |accounts| init::process(accounts, 953_520)).result
}
