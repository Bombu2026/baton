//! Token-2022 byte layouts used by `pay`. Pure bytes, no Solana dependency.
//!
//! A token account starts with the 165-byte base layout of SPL Token
//! (mint 0..32, owner 32..64, amount 64..72). Token-2022 appends the account
//! type byte at offset 165 (`2` = account) and then the extensions.

pub const TOKEN_ACCOUNT_BASE_LEN: usize = 165;
pub const ACCOUNT_TYPE_ACCOUNT: u8 = 2;
pub const TRANSFER_CHECKED_DISCRIMINATOR: u8 = 12;
pub const TRANSFER_CHECKED_DATA_LEN: usize = 10;

const MINT_RANGE: core::ops::Range<usize> = 0..32;
const OWNER_RANGE: core::ops::Range<usize> = 32..64;
const AMOUNT_RANGE: core::ops::Range<usize> = 64..72;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TokenAccountFields {
    pub mint: [u8; 32],
    pub owner: [u8; 32],
    pub amount: u64,
}

pub fn read_token_account(data: &[u8]) -> Option<TokenAccountFields> {
    let is_account = match data.len() {
        TOKEN_ACCOUNT_BASE_LEN => true,
        len if len > TOKEN_ACCOUNT_BASE_LEN => data[TOKEN_ACCOUNT_BASE_LEN] == ACCOUNT_TYPE_ACCOUNT,
        _ => false,
    };
    if !is_account {
        return None;
    }
    Some(TokenAccountFields {
        mint: data[MINT_RANGE].try_into().ok()?,
        owner: data[OWNER_RANGE].try_into().ok()?,
        amount: u64::from_le_bytes(data[AMOUNT_RANGE].try_into().ok()?),
    })
}

pub fn transfer_checked_data(amount: u64, decimals: u8) -> [u8; TRANSFER_CHECKED_DATA_LEN] {
    let a = amount.to_le_bytes();
    [
        TRANSFER_CHECKED_DISCRIMINATOR,
        a[0],
        a[1],
        a[2],
        a[3],
        a[4],
        a[5],
        a[6],
        a[7],
        decimals,
    ]
}

#[cfg(test)]
mod tests {
    extern crate std;
    use super::*;
    use std::vec::Vec;

    fn account_bytes(mint: u8, owner: u8, amount: u64, extra: &[u8]) -> Vec<u8> {
        let mut data = Vec::from([0u8; TOKEN_ACCOUNT_BASE_LEN]);
        data[MINT_RANGE].fill(mint);
        data[OWNER_RANGE].fill(owner);
        data[AMOUNT_RANGE].copy_from_slice(&amount.to_le_bytes());
        data.extend_from_slice(extra);
        data
    }

    #[test]
    fn reads_a_base_token_account() {
        let fields = read_token_account(&account_bytes(1, 2, 42, &[])).unwrap();
        assert_eq!(
            fields,
            TokenAccountFields {
                mint: [1; 32],
                owner: [2; 32],
                amount: 42
            }
        );
    }

    #[test]
    fn reads_a_token_2022_account_with_immutable_owner() {
        // account type 2, then ImmutableOwner TLV: type 7, length 0
        let extra = [ACCOUNT_TYPE_ACCOUNT, 7, 0, 0, 0];
        let fields = read_token_account(&account_bytes(3, 4, u64::MAX, &extra)).unwrap();
        assert_eq!(fields.amount, u64::MAX);
        assert_eq!(fields.owner, [4; 32]);
    }

    #[test]
    fn rejects_a_mint_with_extensions() {
        // account type 1 = mint
        assert_eq!(
            read_token_account(&account_bytes(3, 4, 5, &[1, 0, 0])),
            None
        );
    }

    #[test]
    fn rejects_short_data() {
        assert_eq!(read_token_account(&[]), None);
        assert_eq!(read_token_account(&[0; 82]), None);
        assert_eq!(read_token_account(&[0; TOKEN_ACCOUNT_BASE_LEN - 1]), None);
    }

    #[test]
    fn encodes_transfer_checked() {
        assert_eq!(
            transfer_checked_data(0x0102_0304_0506_0708, 6),
            [12, 8, 7, 6, 5, 4, 3, 2, 1, 6]
        );
    }
}
