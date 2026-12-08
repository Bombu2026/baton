//! The program compares accounts against constants. These tests recompute every
//! constant from independent sources so a typo cannot slip through.

use baton_pot::constants::*;
use sha2::{Digest, Sha256};
use solana_address::Address;
use spl_associated_token_account_interface::address::get_associated_token_address_with_program_id;

#[test]
fn placeholder_program_id_is_sha256_of_its_label() {
    let digest = Sha256::digest(b"baton_pot:program-id:placeholder");
    assert_eq!(digest.as_slice(), PLACEHOLDER_PROGRAM_ID);
}

#[test]
fn placeholder_result_key_is_sha256_of_its_label() {
    let digest = Sha256::digest(b"baton_pot:result-key:placeholder");
    assert_eq!(digest.as_slice(), PLACEHOLDER_RESULT_KEY);
}

#[test]
fn placeholder_cold_key_is_sha256_of_its_label() {
    let digest = Sha256::digest(b"baton_pot:cold-key:placeholder");
    assert_eq!(digest.as_slice(), PLACEHOLDER_COLD_KEY);
}

#[test]
fn devnet_derived_addresses_match_the_spl_derivation() {
    let (pot, pot_bump) = Address::find_program_address(&[POT_SEED], &DEVNET.program_id);
    let (state, state_bump) = Address::find_program_address(&[STATE_SEED], &DEVNET.program_id);
    let ata = get_associated_token_address_with_program_id(
        &pot,
        &DEVNET.mint,
        &spl_token_2022_interface::ID,
    );
    assert_eq!((DEVNET.pot_address, DEVNET.pot_bump), (pot, pot_bump));
    assert_eq!(
        (DEVNET.state_address, DEVNET.state_bump),
        (state, state_bump)
    );
    assert_eq!(DEVNET.pot_ata_address, ata);
}

#[test]
fn mint_is_the_baton_token_2022_mint() {
    let expected: Address = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump"
        .parse()
        .unwrap();
    assert_eq!(MAINNET.mint, expected);
    assert_eq!(MINT_DECIMALS, 6);
}

#[test]
fn program_ids_match_the_spl_interfaces() {
    assert_eq!(TOKEN_2022_PROGRAM_ID, spl_token_2022_interface::ID);
    let memo_v3: Address = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
        .parse()
        .unwrap();
    assert_eq!(MEMO_PROGRAM_ID, memo_v3);
    assert_eq!(SYSTEM_PROGRAM_ID, Address::default());
}

#[test]
fn pot_is_the_canonical_pda_of_its_seed() {
    let (address, bump) = Address::find_program_address(&[POT_SEED], &ID);
    assert_eq!(
        (POT_ADDRESS, POT_BUMP),
        (address, bump),
        "set POT_ADDRESS = \"{address}\" and POT_BUMP = {bump}"
    );
}

#[test]
fn state_is_the_canonical_pda_of_its_seed() {
    let (address, bump) = Address::find_program_address(&[STATE_SEED], &ID);
    assert_eq!(
        (STATE_ADDRESS, STATE_BUMP),
        (address, bump),
        "set STATE_ADDRESS = \"{address}\" and STATE_BUMP = {bump}"
    );
}

#[test]
fn pot_token_account_is_the_token_2022_ata_of_pot() {
    let ata = get_associated_token_address_with_program_id(
        &POT_ADDRESS,
        &MINT,
        &spl_token_2022_interface::ID,
    );
    assert_eq!(POT_ATA_ADDRESS, ata, "set POT_ATA_ADDRESS = \"{ata}\"");
}

#[test]
fn pdas_are_off_curve() {
    assert!(!POT_ADDRESS.is_on_curve());
    assert!(!STATE_ADDRESS.is_on_curve());
    assert!(!POT_ATA_ADDRESS.is_on_curve());
}
