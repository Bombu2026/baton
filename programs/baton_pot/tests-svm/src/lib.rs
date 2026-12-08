//! LiteSVM harness for baton_pot.
//!
//! No keypair exists anywhere: signature verification is off, so any public key
//! can be marked as a signer. Test actors are SHA-256 hashes of labels.
//! Token balances are written directly into token accounts because the real
//! mint has no mint authority; transfers between accounts are real Token-2022
//! instructions.

// `TransactionResult` is LiteSVM's own type; boxing it here would only add noise.
#![allow(clippy::result_large_err)]

pub mod fixtures;
pub mod mint;

use baton_pot::{
    constants::*,
    error::PotError,
    instruction::{INIT_DISCRIMINATOR, PAY_DISCRIMINATOR, ROTATE_DISCRIMINATOR},
    logic::payout_window,
    state::{self, PotState},
};
use litesvm::{types::TransactionResult, LiteSVM};
use sha2::{Digest, Sha256};
use solana_account::Account;
use solana_address::Address;
use solana_clock::Clock;
use solana_instruction::{error::InstructionError, AccountMeta, Instruction};
use solana_message::Message;
use solana_signature::Signature;
use solana_transaction::Transaction;
use solana_transaction_error::TransactionError;
use spl_associated_token_account_interface::{
    address::get_associated_token_address_with_program_id,
    instruction::create_associated_token_account_idempotent,
};
use spl_token_2022_interface::{
    extension::{memo_transfer::instruction::enable_required_transfer_memos, ExtensionType},
    instruction::{reallocate, transfer_checked},
};

pub const DEFAULT_PROGRAM_SO: &str =
    concat!(env!("CARGO_MANIFEST_DIR"), "/../target/deploy/baton_pot.so");

/// The binary under test: `BATON_POT_SO` if set, else `target/deploy/baton_pot.so`.
pub fn program_so() -> String {
    std::env::var("BATON_POT_SO").unwrap_or_else(|_| DEFAULT_PROGRAM_SO.to_owned())
}
pub const DAY: u64 = 20_794; // 2026-12-07
pub const MEMO: &[u8] = b"baton day=20794 winner=W score=1234 list=abcd";
pub const SOL: u64 = 1_000_000_000;
pub const POT_SOL: u64 = 3_000_000;
pub const TOKEN_CLASSIC: Address =
    Address::from_str_const("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
pub const MEMO_V1: Address = Address::from_str_const("Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo");
const TOKEN_AMOUNT_OFFSET: usize = 64;

pub fn actor(name: &str) -> Address {
    let digest: [u8; 32] = Sha256::digest(format!("baton_pot:test:{name}")).into();
    Address::new_from_array(digest)
}

pub fn payer() -> Address {
    actor("payer")
}

pub fn window(day: u64) -> (i64, i64) {
    payout_window(day).expect("realistic day")
}

pub fn ata(owner: &Address) -> Address {
    get_associated_token_address_with_program_id(owner, &MINT, &TOKEN_2022_PROGRAM_ID)
}

pub fn init_instruction(payer: &Address) -> Instruction {
    Instruction {
        program_id: ID,
        accounts: vec![
            AccountMeta::new(*payer, true),
            AccountMeta::new(STATE_ADDRESS, false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM_ID, false),
        ],
        data: vec![INIT_DISCRIMINATOR],
    }
}

pub fn pay_data(day: u64, memo: &[u8]) -> Vec<u8> {
    [&[PAY_DISCRIMINATOR][..], &day.to_le_bytes(), memo].concat()
}

/// `rotate` signed (or not) by `signer`, installing `new_result_key`, which
/// co-signs as the third account.
pub fn rotate_instruction(signer: &Address, signs: bool, new_result_key: &Address) -> Instruction {
    rotate_instruction_with(signer, signs, new_result_key, new_result_key, true)
}

/// `rotate` with any co-signer, signing or not.
pub fn rotate_instruction_with(
    signer: &Address,
    signs: bool,
    new_result_key: &Address,
    co_signer: &Address,
    co_signs: bool,
) -> Instruction {
    Instruction {
        program_id: ID,
        accounts: vec![
            AccountMeta::new_readonly(*signer, signs),
            AccountMeta::new(STATE_ADDRESS, false),
            AccountMeta::new_readonly(*co_signer, co_signs),
        ],
        data: [&[ROTATE_DISCRIMINATOR][..], new_result_key.as_ref()].concat(),
    }
}

/// The eight accounts of `pay`, each one replaceable by a test. The result key
/// defaults to the initial one; after a rotation, set it to the new key.
#[derive(Clone)]
pub struct PayAccounts {
    pub result_key: Address,
    pub result_key_signs: bool,
    pub state: Address,
    pub pot: Address,
    pub pot_token_account: Address,
    pub destination: Address,
    pub mint: Address,
    pub token_program: Address,
    pub memo_program: Address,
}

impl PayAccounts {
    pub fn to(destination: Address) -> Self {
        PayAccounts {
            result_key: INITIAL_RESULT_KEY,
            result_key_signs: true,
            state: STATE_ADDRESS,
            pot: POT_ADDRESS,
            pot_token_account: POT_ATA_ADDRESS,
            destination,
            mint: MINT,
            token_program: TOKEN_2022_PROGRAM_ID,
            memo_program: MEMO_PROGRAM_ID,
        }
    }

    pub fn metas(&self) -> Vec<AccountMeta> {
        vec![
            AccountMeta::new_readonly(self.result_key, self.result_key_signs),
            AccountMeta::new(self.state, false),
            AccountMeta::new_readonly(self.pot, false),
            AccountMeta::new(self.pot_token_account, false),
            AccountMeta::new(self.destination, false),
            AccountMeta::new_readonly(self.mint, false),
            AccountMeta::new_readonly(self.token_program, false),
            AccountMeta::new_readonly(self.memo_program, false),
        ]
    }

    pub fn instruction(&self, day: u64, memo: &[u8]) -> Instruction {
        Instruction {
            program_id: ID,
            accounts: self.metas(),
            data: pay_data(day, memo),
        }
    }
}

/// Mainnet features as captured by LiteSVM (SBPF v3 included), set before the
/// builtins that are built from them, then the real mainnet programs. Devnet's
/// extra SIMD-0500 gates deployment only; LiteSVM would refuse the v0 Token-2022.
pub fn cluster_svm() -> LiteSVM {
    let mut svm = LiteSVM::default()
        .with_feature_set(LiteSVM::mainnet_feature_set())
        .with_builtins()
        .with_lamports(1_000_000 * SOL)
        .with_sysvars()
        .with_feature_accounts()
        .with_default_programs()
        .with_sigverify(false)
        .with_blockhash_check(true);
    fixtures::load_real_programs(&mut svm);
    svm
}

pub struct Env {
    pub svm: LiteSVM,
    signatures_sent: u64,
}

impl Env {
    /// Program, real mint, funded payer, result key and cold key.
    /// Clock at 2026-12-07 12:00 UTC.
    pub fn new() -> Self {
        let path = program_so();
        let program = std::fs::read(&path).unwrap_or_else(|error| {
            panic!("{path} is missing ({error}): run `cargo build-sbf` in programs/baton_pot")
        });
        let mut svm = cluster_svm();
        svm.add_program(ID, &program).expect("program loads");
        svm.set_account(MINT, mint::load_real_mint_at(&MINT).account)
            .expect("mint");
        let mut env = Env {
            svm,
            signatures_sent: 0,
        };
        env.fund(&payer(), 100 * SOL);
        env.fund(&INITIAL_RESULT_KEY, SOL);
        env.fund(&COLD_KEY, SOL);
        env.set_time(DAY as i64 * 86_400 + 43_200);
        env
    }

    /// Initialized pot holding `amount`, pot PDA holding `POT_SOL`, winner ATA ready.
    pub fn ready(amount: u64) -> (Self, Address) {
        let mut env = Env::new();
        env.fund(&POT_ADDRESS, POT_SOL);
        env.init().expect("init");
        env.create_ata(&POT_ADDRESS);
        if amount > 0 {
            env.donate("donor", amount).expect("donation");
        }
        let winner_account = env.create_ata(&actor("winner"));
        (env, winner_account)
    }

    pub fn fund(&mut self, address: &Address, lamports: u64) {
        let account = Account {
            lamports,
            data: vec![],
            owner: SYSTEM_PROGRAM_ID,
            executable: false,
            rent_epoch: 0,
        };
        self.svm.set_account(*address, account).expect("fund");
    }

    pub fn set_time(&mut self, unix_timestamp: i64) {
        let clock = Clock {
            unix_timestamp,
            ..self.svm.get_sysvar::<Clock>()
        };
        self.svm.set_sysvar(&clock);
    }

    fn fresh_signature(&mut self) -> Signature {
        self.signatures_sent += 1;
        let mut bytes = [0xBA; 64];
        bytes[..8].copy_from_slice(&self.signatures_sent.to_le_bytes());
        Signature::from(bytes)
    }

    pub fn transaction(&mut self, instructions: &[Instruction]) -> Transaction {
        let message =
            Message::new_with_blockhash(instructions, Some(&payer()), &self.svm.latest_blockhash());
        let count = usize::from(message.header.num_required_signatures);
        let signatures = (0..count).map(|_| self.fresh_signature()).collect();
        Transaction {
            signatures,
            message,
        }
    }

    pub fn send(&mut self, instructions: &[Instruction]) -> TransactionResult {
        let transaction = self.transaction(instructions);
        self.svm.send_transaction(transaction)
    }

    pub fn init(&mut self) -> TransactionResult {
        self.send(&[init_instruction(&payer())])
    }

    pub fn create_ata(&mut self, owner: &Address) -> Address {
        let instruction = create_associated_token_account_idempotent(
            &payer(),
            owner,
            &MINT,
            &TOKEN_2022_PROGRAM_ID,
        );
        self.send(&[instruction]).expect("ATA creation");
        ata(owner)
    }

    pub fn set_balance(&mut self, token_account: &Address, amount: u64) {
        let mut account = self
            .svm
            .get_account(token_account)
            .expect("token account exists");
        account.data[TOKEN_AMOUNT_OFFSET..TOKEN_AMOUNT_OFFSET + 8]
            .copy_from_slice(&amount.to_le_bytes());
        self.svm
            .set_account(*token_account, account)
            .expect("set balance");
    }

    pub fn balance(&self, token_account: &Address) -> u64 {
        let account = self
            .svm
            .get_account(token_account)
            .expect("token account exists");
        let bytes = &account.data[TOKEN_AMOUNT_OFFSET..TOKEN_AMOUNT_OFFSET + 8];
        u64::from_le_bytes(bytes.try_into().expect("8 bytes"))
    }

    pub fn lamports(&self, address: &Address) -> u64 {
        self.svm
            .get_account(address)
            .map_or(0, |account| account.lamports)
    }

    /// A real Token-2022 transfer from a donor's own ATA to the pot ATA.
    pub fn donate(&mut self, donor: &str, amount: u64) -> TransactionResult {
        let donor_wallet = actor(donor);
        let donor_account = self.create_ata(&donor_wallet);
        self.set_balance(&donor_account, self.balance(&donor_account) + amount);
        let transfer = transfer_checked(
            &TOKEN_2022_PROGRAM_ID,
            &donor_account,
            &MINT,
            &POT_ATA_ADDRESS,
            &donor_wallet,
            &[],
            amount,
            MINT_DECIMALS,
        )
        .expect("transfer instruction");
        self.send(&[transfer])
    }

    pub fn require_memos(&mut self, token_account: &Address, owner: &Address) {
        let grow = reallocate(
            &TOKEN_2022_PROGRAM_ID,
            token_account,
            &payer(),
            owner,
            &[],
            &[ExtensionType::MemoTransfer],
        )
        .expect("reallocate");
        let enable =
            enable_required_transfer_memos(&TOKEN_2022_PROGRAM_ID, token_account, owner, &[])
                .expect("enable memos");
        self.send(&[grow, enable]).expect("MemoTransfer enabled");
    }

    pub fn pay(&mut self, day: u64, destination: &Address) -> TransactionResult {
        self.send(&[PayAccounts::to(*destination).instruction(day, MEMO)])
    }

    /// `pay` signed by `result_key` instead of the initial result key.
    pub fn pay_as(
        &mut self,
        result_key: &Address,
        day: u64,
        destination: &Address,
    ) -> TransactionResult {
        let accounts = PayAccounts {
            result_key: *result_key,
            ..PayAccounts::to(*destination)
        };
        self.send(&[accounts.instruction(day, MEMO)])
    }

    /// `rotate` signed by the cold key.
    pub fn rotate(&mut self, new_result_key: &Address) -> TransactionResult {
        self.send(&[rotate_instruction(&COLD_KEY, true, new_result_key)])
    }

    pub fn state(&self) -> PotState {
        let account = self.svm.get_account(&STATE_ADDRESS).expect("state exists");
        state::decode(&account.data).expect("state layout")
    }

    pub fn last_paid_day(&self) -> u64 {
        self.state().last_paid_day
    }
}

impl Default for Env {
    fn default() -> Self {
        Env::new()
    }
}

pub fn instruction_error(result: &TransactionResult) -> InstructionError {
    match result {
        Err(failed) => match &failed.err {
            TransactionError::InstructionError(_, error) => error.clone(),
            other => panic!("expected an instruction error, got {other:?}"),
        },
        Ok(_) => panic!("expected a failure, the transaction succeeded"),
    }
}

pub fn assert_pot_error(result: &TransactionResult, expected: PotError) {
    assert_eq!(
        instruction_error(result),
        InstructionError::Custom(expected as u32),
        "expected {expected:?}"
    );
}
