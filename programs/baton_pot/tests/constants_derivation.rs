//! Recomputes every derived constant of both clusters from independent sources:
//! SHA-256 for the placeholders, `find_program_address` for the PDAs and the
//! Associated Token Account derivation `[owner, token program, mint]` for the
//! pot token account. A failing test prints the value to engrave.

use baton_pot::constants::*;
use sha2::{Digest, Sha256};
use solana_address::Address;

fn clusters() -> [(&'static str, Cluster); 2] {
    [("mainnet", MAINNET), ("devnet", DEVNET)]
}

#[test]
fn placeholders_are_sha256_of_their_labels() {
    let labelled = [
        ("baton_pot:program-id:placeholder", PLACEHOLDER_PROGRAM_ID),
        ("baton_pot:result-key:placeholder", PLACEHOLDER_RESULT_KEY),
        ("baton_pot:cold-key:placeholder", PLACEHOLDER_COLD_KEY),
    ];
    for (label, bytes) in labelled {
        assert_eq!(
            Sha256::digest(label.as_bytes()).as_slice(),
            bytes,
            "{label}"
        );
    }
}

#[test]
fn devnet_cluster_holds_the_published_devnet_keys() {
    assert_eq!(
        DEVNET.program_id.to_string(),
        "BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo"
    );
    assert_eq!(
        DEVNET.initial_result_key.to_string(),
        "4dDydmEYZKiBHEZSjCZ7PWXux15TFW9TXoEiAuXQjaBV"
    );
    assert_eq!(
        DEVNET.cold_key.to_string(),
        "D8S2NzBwDTA6Je1qapUUmCVSsADppJq9B75cLyt7x56x"
    );
    assert_eq!(
        DEVNET.mint.to_string(),
        "8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ"
    );
    assert!(!DEVNET.uses_placeholder_keys());
}

#[test]
fn mainnet_mint_is_the_baton_token_2022_mint() {
    assert_eq!(
        MAINNET.mint.to_string(),
        "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump"
    );
    assert_eq!(MINT_DECIMALS, 6);
}

#[test]
fn program_ids_are_the_official_ones_on_every_cluster() {
    assert_eq!(
        TOKEN_2022_PROGRAM_ID.to_string(),
        "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
    );
    assert_eq!(
        MEMO_PROGRAM_ID.to_string(),
        "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
    );
    assert_eq!(
        ASSOCIATED_TOKEN_PROGRAM_ID.to_string(),
        "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
    );
    assert_eq!(SYSTEM_PROGRAM_ID, Address::default());
}

#[test]
fn pot_is_the_canonical_pda_of_its_seed_in_each_cluster() {
    for (name, cluster) in clusters() {
        let (address, bump) = Address::find_program_address(&[POT_SEED], &cluster.program_id);
        assert_eq!(
            (&cluster.pot_address, cluster.pot_bump),
            (&address, bump),
            "{name}: set pot_address = \"{address}\" and pot_bump = {bump}"
        );
    }
}

#[test]
fn state_is_the_canonical_pda_of_its_seed_in_each_cluster() {
    for (name, cluster) in clusters() {
        let (address, bump) = Address::find_program_address(&[STATE_SEED], &cluster.program_id);
        assert_eq!(
            (&cluster.state_address, cluster.state_bump),
            (&address, bump),
            "{name}: set state_address = \"{address}\" and state_bump = {bump}"
        );
    }
}

#[test]
fn pot_token_account_is_the_token_2022_ata_of_pot_in_each_cluster() {
    for (name, cluster) in clusters() {
        let seeds: [&[u8]; 3] = [
            cluster.pot_address.as_ref(),
            TOKEN_2022_PROGRAM_ID.as_ref(),
            cluster.mint.as_ref(),
        ];
        let (ata, _) = Address::find_program_address(&seeds, &ASSOCIATED_TOKEN_PROGRAM_ID);
        assert_eq!(
            cluster.pot_ata_address, ata,
            "{name}: set pot_ata_address = \"{ata}\""
        );
    }
}

#[test]
fn derived_addresses_are_off_curve() {
    for (name, cluster) in clusters() {
        for address in [
            &cluster.pot_address,
            &cluster.state_address,
            &cluster.pot_ata_address,
        ] {
            assert!(!address.is_on_curve(), "{name}: {address} is on the curve");
        }
    }
}

#[test]
fn active_cluster_is_mainnet_unless_the_devnet_feature_is_on() {
    let expected = if cfg!(feature = "devnet") {
        DEVNET
    } else {
        MAINNET
    };
    assert_eq!(ID, expected.program_id);
    assert_eq!(MINT, expected.mint);
    assert_eq!(INITIAL_RESULT_KEY, expected.initial_result_key);
    assert_eq!(COLD_KEY, expected.cold_key);
    assert_eq!(
        (POT_ADDRESS, POT_BUMP),
        (expected.pot_address, expected.pot_bump)
    );
    assert_eq!(
        (STATE_ADDRESS, STATE_BUMP),
        (expected.state_address, expected.state_bump)
    );
    assert_eq!(POT_ATA_ADDRESS, expected.pot_ata_address);
}
