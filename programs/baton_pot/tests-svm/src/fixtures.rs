//! Real mainnet programs and the real $BATON mint, dumped read-only:
//!
//! ```text
//! solana program dump TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb fixtures/token-2022.so -um
//! solana program dump ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL fixtures/ata.so -um
//! solana program dump MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr fixtures/memo.so -um
//! solana account Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump -um --output json -o fixtures/baton-mint.json
//! ```
//!
//! The harness loads these programs over the copies LiteSVM bundles, so the
//! tests run the bytes that devnet and mainnet run.

use base64::{engine::general_purpose::STANDARD, Engine};
use litesvm::LiteSVM;
use serde_json::Value;
use solana_account::Account;
use solana_address::Address;

pub const FIXTURES_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/fixtures");
pub const MINT_FIXTURE: &str = "baton-mint.json";

pub const BPF_LOADER_2: Address =
    Address::from_str_const("BPFLoader2111111111111111111111111111111111");
pub const BPF_LOADER_UPGRADEABLE: Address =
    Address::from_str_const("BPFLoaderUpgradeab1e11111111111111111111111");

const E_SHOFF_OFFSET: usize = 40;
const E_SHENTSIZE_OFFSET: usize = 58;
const E_SHNUM_OFFSET: usize = 60;

pub struct ProgramFixture {
    pub file: &'static str,
    pub program_id: Address,
    pub loader: Address,
    /// Length of the ELF itself. An upgradeable program's dump is its whole
    /// programdata, zero-padded beyond the ELF.
    pub elf_len: usize,
    /// SHA-256 of the first `elf_len` bytes, in hex.
    pub elf_sha256: &'static str,
}

/// Token-2022 `program@v11.1.0`, the ELF both clusters run
/// (research/plan/launch.md §2: 611 056 bytes, `3dde54d2…cb954`).
pub const TOKEN_2022: ProgramFixture = ProgramFixture {
    file: "token-2022.so",
    program_id: Address::from_str_const("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"),
    loader: BPF_LOADER_UPGRADEABLE,
    elf_len: 611_056,
    elf_sha256: "3dde54d202caa2d10514fd58a154df5f26f07643f9f5fd0402ff08084f0cb954",
};

/// Identical to LiteSVM 0.12's `spl_associated_token_account-1.1.1.so`.
pub const ATA: ProgramFixture = ProgramFixture {
    file: "ata.so",
    program_id: Address::from_str_const("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"),
    loader: BPF_LOADER_2,
    elf_len: 105_032,
    elf_sha256: "6804554e69fd3a58caa191dc4a58f4c67223d30ca28ab8987f39fc18d2f7374d",
};

/// MemoSq4, identical to LiteSVM 0.12's `spl_memo-3.0.0.so`.
pub const MEMO: ProgramFixture = ProgramFixture {
    file: "memo.so",
    program_id: Address::from_str_const("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
    loader: BPF_LOADER_2,
    elf_len: 74_800,
    elf_sha256: "f520eaf096361abbb9639ea4dc3e5388a87b9330e121f476607b87c46ef67954",
};

pub const PROGRAM_FIXTURES: [&ProgramFixture; 3] = [&TOKEN_2022, &ATA, &MEMO];

/// Replaces LiteSVM's bundled Token-2022, ATA and Memo with the dumped ones,
/// each under the loader that owns it on mainnet.
pub fn load_real_programs(svm: &mut LiteSVM) {
    PROGRAM_FIXTURES.iter().for_each(|fixture| {
        svm.add_program_with_loader(fixture.program_id, &read(fixture.file), fixture.loader)
            .unwrap_or_else(|error| panic!("{} does not load: {error:?}", fixture.file));
    });
}

/// The mint account exactly as `solana account --output json` dumped it.
pub fn mint_account() -> (Address, Account) {
    let path = path(MINT_FIXTURE);
    let raw = std::fs::read_to_string(&path).unwrap_or_else(|error| panic!("{path}: {error}"));
    let json: Value = serde_json::from_str(&raw).expect("valid JSON");
    let account = &json["account"];
    let field = |name: &str| account[name].as_u64().expect("u64 field");
    let address = |value: &Value| value.as_str().expect("base58").parse().expect("address");
    assert_eq!(account["data"][1], "base64");
    let data = STANDARD
        .decode(account["data"][0].as_str().expect("base64 data"))
        .expect("valid base64");
    let decoded = Account {
        lamports: field("lamports"),
        data,
        owner: address(&account["owner"]),
        executable: account["executable"].as_bool().expect("executable"),
        rent_epoch: field("rentEpoch"),
    };
    (address(&json["pubkey"]), decoded)
}

pub fn path(file: &str) -> String {
    format!("{FIXTURES_DIR}/{file}")
}

pub fn read(file: &str) -> Vec<u8> {
    let path = path(file);
    std::fs::read(&path).unwrap_or_else(|error| panic!("{path} is missing ({error})"))
}

/// End of the section header table, the last part of an ELF the linker writes.
pub fn elf_len(bytes: &[u8]) -> usize {
    let field = |offset: usize, len: usize| {
        let mut buffer = [0u8; 8];
        buffer[..len].copy_from_slice(&bytes[offset..offset + len]);
        usize::try_from(u64::from_le_bytes(buffer)).expect("usize")
    };
    field(E_SHOFF_OFFSET, 8) + field(E_SHNUM_OFFSET, 2) * field(E_SHENTSIZE_OFFSET, 2)
}
