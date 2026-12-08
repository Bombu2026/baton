//! The dumped mainnet programs and mint are the bytes the plan names. These
//! checks need no program binary.

use baton_pot::constants::{MAINNET, TOKEN_2022_PROGRAM_ID};
use baton_pot_tests_svm::fixtures::{self, elf_len, ProgramFixture, PROGRAM_FIXTURES, TOKEN_2022};
use serde_json::Value;
use sha2::{Digest, Sha256};

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn check_program(fixture: &ProgramFixture) {
    let bytes = fixtures::read(fixture.file);
    assert_eq!(&bytes[..4], b"\x7fELF", "{}", fixture.file);
    assert_eq!(elf_len(&bytes), fixture.elf_len, "{}", fixture.file);
    assert_eq!(
        hex(&Sha256::digest(&bytes[..fixture.elf_len])),
        fixture.elf_sha256,
        "{}",
        fixture.file
    );
    assert!(
        bytes[fixture.elf_len..].iter().all(|&byte| byte == 0),
        "{}: only zero padding may follow the ELF",
        fixture.file
    );
}

#[test]
fn dumped_programs_hash_to_the_expected_elves() {
    PROGRAM_FIXTURES
        .iter()
        .for_each(|fixture| check_program(fixture));
}

#[test]
fn token_2022_hash_is_the_one_research_measured_on_both_clusters() {
    assert!(TOKEN_2022.elf_sha256.starts_with("3dde54d2"));
    assert!(TOKEN_2022.elf_sha256.ends_with("cb954"));
    assert_eq!(TOKEN_2022.elf_len, 611_056);
}

#[test]
fn mint_fixture_is_the_real_baton_mint() {
    let raw = std::fs::read_to_string(fixtures::path(fixtures::MINT_FIXTURE)).expect("mint dump");
    let json: Value = serde_json::from_str(&raw).expect("valid JSON");
    assert_eq!(json["pubkey"], MAINNET.mint.to_string());
    let account = &json["account"];
    assert_eq!(account["owner"], TOKEN_2022_PROGRAM_ID.to_string());
    assert_eq!(account["executable"], false);
    assert_eq!(account["space"], 364);
    assert_eq!(account["data"][1], "base64");
}
