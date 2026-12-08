//! Every address the program accepts is a constant. Account validation is a
//! comparison against these values.
//!
//! Two clusters exist. The default build and feature `mainnet` use `MAINNET`.
//! Feature `devnet` uses `DEVNET`: a test mint and keys of their own. A
//! deployable build (`mainnet` or `devnet`) refuses to compile while one of its
//! keys is still a placeholder. `tests/constants_derivation.rs` recomputes each
//! derived value and prints the value to engrave if one drifts.

use pinocchio::Address;

// Mainnet placeholders are SHA-256 hashes of labels. Nobody holds a private key
// for them.

/// SHA-256("baton_pot:program-id:placeholder")
pub const PLACEHOLDER_PROGRAM_ID: [u8; 32] = [
    0x98, 0x93, 0x64, 0x0d, 0xba, 0x3d, 0x6a, 0x7a, 0x61, 0x18, 0x5c, 0x9a, 0xeb, 0x20, 0x1f, 0x6a,
    0x25, 0xf2, 0xb5, 0x2c, 0x72, 0x6e, 0x00, 0xb2, 0x72, 0xe1, 0xd3, 0xbd, 0x41, 0x2d, 0x9d, 0x8d,
];
/// SHA-256("baton_pot:result-key:placeholder")
pub const PLACEHOLDER_RESULT_KEY: [u8; 32] = [
    0x66, 0x4d, 0x48, 0x9c, 0xfe, 0x2d, 0x7a, 0x57, 0x30, 0x1d, 0x7f, 0x88, 0x10, 0xc3, 0xe7, 0x75,
    0xcd, 0x63, 0x2b, 0xef, 0xdd, 0x6b, 0x89, 0x08, 0xcb, 0x4b, 0x3f, 0xc3, 0xfc, 0xda, 0x79, 0x72,
];
/// SHA-256("baton_pot:cold-key:placeholder")
pub const PLACEHOLDER_COLD_KEY: [u8; 32] = [
    0xbe, 0x6c, 0xb7, 0x58, 0x64, 0x43, 0x07, 0x8c, 0x76, 0xfa, 0x34, 0x32, 0x63, 0x86, 0xd6, 0xd9,
    0x85, 0xa4, 0xf4, 0x51, 0x83, 0xf8, 0x19, 0xe9, 0x88, 0x41, 0x64, 0xde, 0xb8, 0xfd, 0x4b, 0x35,
];
const PLACEHOLDERS: [[u8; 32]; 3] = [
    PLACEHOLDER_PROGRAM_ID,
    PLACEHOLDER_RESULT_KEY,
    PLACEHOLDER_COLD_KEY,
];

/// The engraved addresses of one cluster.
pub struct Cluster {
    pub program_id: Address,
    /// Written into `State` by `init`. Afterwards only `rotate` changes it.
    pub initial_result_key: Address,
    /// Signs `rotate`, nothing else. It can never become the result key.
    pub cold_key: Address,
    pub mint: Address,
    /// find_program_address(["pot"], program_id)
    pub pot_address: Address,
    pub pot_bump: u8,
    /// find_program_address(["state"], program_id)
    pub state_address: Address,
    pub state_bump: u8,
    /// Associated token account of `pot_address` for `mint` under Token-2022.
    pub pot_ata_address: Address,
}

impl Cluster {
    pub const fn uses_placeholder_keys(&self) -> bool {
        is_placeholder(self.program_id.as_array())
            || is_placeholder(self.initial_result_key.as_array())
            || is_placeholder(self.cold_key.as_array())
            || is_placeholder(self.mint.as_array())
    }

    /// The cold key differs from the initial result key and neither is null.
    pub const fn keeps_keys_apart(&self) -> bool {
        let null = SYSTEM_PROGRAM_ID.as_array();
        !same_bytes(self.cold_key.as_array(), self.initial_result_key.as_array())
            && !same_bytes(self.cold_key.as_array(), null)
            && !same_bytes(self.initial_result_key.as_array(), null)
    }
}

pub const MAINNET: Cluster = Cluster {
    program_id: Address::new_from_array(PLACEHOLDER_PROGRAM_ID),
    initial_result_key: Address::new_from_array(PLACEHOLDER_RESULT_KEY),
    cold_key: Address::new_from_array(PLACEHOLDER_COLD_KEY),
    mint: Address::from_str_const("Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump"),
    pot_address: Address::from_str_const("F1CJPpEEkTuXGW2x5xTFN3GCK3oercoHQrb3hcm9hjHB"),
    pot_bump: 254,
    state_address: Address::from_str_const("CPFx1zd4hauytoVTzE53bApXGQE9nEdQjxHqZXjMv9kM"),
    state_bump: 255,
    pot_ata_address: Address::from_str_const("g7cApXcPhKorH971RpX4vt3AJFss9mFKyF6suytBcU2"),
};

/// Devnet keys created on 2026-12-08. Their keypairs stay outside the
/// repository. The test mint is a Token-2022 mint with 6 decimals, a metadata
/// pointer and token metadata, like the real one.
pub const DEVNET: Cluster = Cluster {
    program_id: Address::from_str_const("BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo"),
    initial_result_key: Address::from_str_const("4dDydmEYZKiBHEZSjCZ7PWXux15TFW9TXoEiAuXQjaBV"),
    cold_key: Address::from_str_const("D8S2NzBwDTA6Je1qapUUmCVSsADppJq9B75cLyt7x56x"),
    mint: Address::from_str_const("8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ"),
    pot_address: Address::from_str_const("AzAi7oP8tnC1Yi3WKDk4XRb3HMttkjYEPh7tAQsmELSB"),
    pot_bump: 255,
    state_address: Address::from_str_const("2YeJncXJoRcoVbZNADYq73n5GeBQeJxj3Q5yKQ9oC54n"),
    state_bump: 255,
    pot_ata_address: Address::from_str_const("9U3Uuf6u3MZqPNVqrCLJiVAFcTxqpujh56HSr6zc9CH3"),
};

#[cfg(not(feature = "devnet"))]
pub const ACTIVE: Cluster = MAINNET;
#[cfg(feature = "devnet")]
pub const ACTIVE: Cluster = DEVNET;

pub const ID: Address = ACTIVE.program_id;
pub const INITIAL_RESULT_KEY: Address = ACTIVE.initial_result_key;
pub const COLD_KEY: Address = ACTIVE.cold_key;
pub const MINT: Address = ACTIVE.mint;
pub const POT_ADDRESS: Address = ACTIVE.pot_address;
pub const POT_BUMP: u8 = ACTIVE.pot_bump;
pub const STATE_ADDRESS: Address = ACTIVE.state_address;
pub const STATE_BUMP: u8 = ACTIVE.state_bump;
pub const POT_ATA_ADDRESS: Address = ACTIVE.pot_ata_address;

pub const MINT_DECIMALS: u8 = 6;
pub const TOKEN_2022_PROGRAM_ID: Address =
    Address::from_str_const("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
pub const MEMO_PROGRAM_ID: Address =
    Address::from_str_const("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
pub const SYSTEM_PROGRAM_ID: Address = Address::new_from_array([0; 32]);
/// Not used on-chain. Clients and tests derive the pot token account with it.
pub const ASSOCIATED_TOKEN_PROGRAM_ID: Address =
    Address::from_str_const("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

pub const POT_SEED: &[u8] = b"pot";
pub const STATE_SEED: &[u8] = b"state";

const fn same_bytes(left: &[u8; 32], right: &[u8; 32]) -> bool {
    let mut index = 0;
    while index < 32 {
        if left[index] != right[index] {
            return false;
        }
        index += 1;
    }
    true
}

const fn is_placeholder(bytes: &[u8; 32]) -> bool {
    let mut index = 0;
    while index < PLACEHOLDERS.len() {
        if same_bytes(bytes, &PLACEHOLDERS[index]) {
            return true;
        }
        index += 1;
    }
    false
}

/// True while the active cluster still holds a placeholder key.
pub const fn uses_placeholder_keys() -> bool {
    ACTIVE.uses_placeholder_keys()
}

/// Byte substring search usable in a constant, for the security.txt guard.
pub const fn contains_text(haystack: &str, needle: &str) -> bool {
    let (haystack, needle) = (haystack.as_bytes(), needle.as_bytes());
    let mut start = 0;
    while start + needle.len() <= haystack.len() {
        let mut matched = 0;
        while matched < needle.len() && haystack[start + matched] == needle[matched] {
            matched += 1;
        }
        if matched == needle.len() {
            return true;
        }
        start += 1;
    }
    false
}

#[cfg(all(feature = "mainnet", feature = "devnet"))]
compile_error!("features `mainnet` and `devnet` are exclusive: enable one of them");

// Invariant 12 from the first day: the cold key is never the result key.
const _: () = assert!(
    ACTIVE.keeps_keys_apart(),
    "the cold key must differ from the initial result key and neither may be null"
);

// A deployable build refuses to compile while a placeholder key remains.
#[cfg(feature = "mainnet")]
const _: () = assert!(
    !MAINNET.uses_placeholder_keys(),
    "feature `mainnet` requires the real program id, initial result key and cold key in src/constants.rs"
);
#[cfg(feature = "devnet")]
const _: () = assert!(
    !DEVNET.uses_placeholder_keys(),
    "feature `devnet` requires the devnet program id, initial result key, cold key and test mint in src/constants.rs"
);
#[cfg(any(feature = "mainnet", feature = "devnet"))]
const _: () = assert!(
    !contains_text(crate::SECURITY_TXT, "placeholder"),
    "a deployable build requires the security_txt! fields filled in src/lib.rs"
);

#[cfg(test)]
mod tests {
    use super::*;
    use std::vec::Vec;

    fn fixed_addresses(cluster: &Cluster) -> [Address; 10] {
        [
            cluster.program_id.clone(),
            cluster.initial_result_key.clone(),
            cluster.cold_key.clone(),
            cluster.mint.clone(),
            cluster.pot_address.clone(),
            cluster.state_address.clone(),
            cluster.pot_ata_address.clone(),
            TOKEN_2022_PROGRAM_ID,
            MEMO_PROGRAM_ID,
            SYSTEM_PROGRAM_ID,
        ]
    }

    fn assert_distinct(addresses: &[Address]) {
        for (i, left) in addresses.iter().enumerate() {
            for right in addresses.iter().skip(i + 1) {
                assert_ne!(left, right);
            }
        }
    }

    #[test]
    fn deployable_features_reject_placeholder_keys() {
        assert!(
            !(cfg!(feature = "mainnet") && MAINNET.uses_placeholder_keys()),
            "feature `mainnet` is on while a placeholder key is still set"
        );
        assert!(
            !(cfg!(feature = "devnet") && DEVNET.uses_placeholder_keys()),
            "feature `devnet` is on while a placeholder key is still set"
        );
    }

    #[test]
    fn only_mainnet_still_holds_placeholders() {
        assert!(MAINNET.uses_placeholder_keys());
        assert!(!DEVNET.uses_placeholder_keys());
        assert_eq!(uses_placeholder_keys(), !cfg!(feature = "devnet"));
    }

    #[test]
    fn a_single_placeholder_is_enough_to_be_detected() {
        let real = [42; 32];
        let only_cold_key_left = Cluster {
            program_id: Address::new_from_array(real),
            initial_result_key: Address::new_from_array([43; 32]),
            mint: Address::new_from_array([44; 32]),
            ..MAINNET
        };
        assert!(only_cold_key_left.uses_placeholder_keys());
        let none_left = Cluster {
            cold_key: Address::new_from_array([45; 32]),
            ..only_cold_key_left
        };
        assert!(!none_left.uses_placeholder_keys());
    }

    #[test]
    fn fixed_addresses_are_distinct_in_each_cluster() {
        assert_distinct(&fixed_addresses(&MAINNET));
        assert_distinct(&fixed_addresses(&DEVNET));
    }

    #[test]
    fn devnet_shares_no_engraved_key_with_mainnet() {
        let keys: Vec<Address> = [MAINNET, DEVNET]
            .iter()
            .flat_map(|cluster| fixed_addresses(cluster).into_iter().take(7))
            .collect();
        assert_distinct(&keys);
    }

    #[test]
    fn cold_key_never_starts_as_a_result_key() {
        for cluster in [MAINNET, DEVNET] {
            assert!(cluster.keeps_keys_apart());
        }
        let cold_is_result = Cluster {
            cold_key: MAINNET.initial_result_key.clone(),
            ..MAINNET
        };
        assert!(!cold_is_result.keeps_keys_apart());
        let null_result = Cluster {
            initial_result_key: SYSTEM_PROGRAM_ID,
            ..MAINNET
        };
        assert!(!null_result.keeps_keys_apart());
        let null_cold = Cluster {
            cold_key: SYSTEM_PROGRAM_ID,
            ..MAINNET
        };
        assert!(!null_cold.keeps_keys_apart());
    }
}
