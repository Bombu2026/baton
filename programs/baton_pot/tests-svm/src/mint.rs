//! The real $BATON mint, read from the mainnet dump in `fixtures/baton-mint.json`,
//! and its rebuild at another address for the devnet test mint.
//! Any extension the dump holds but this loader does not rebuild makes it panic,
//! so a new extension cannot slip into the tests unnoticed.

use crate::fixtures;
use baton_pot::constants::TOKEN_2022_PROGRAM_ID;
use solana_account::Account;
use solana_address::Address;
use solana_nullable::MaybeNull;
use spl_token_2022_interface::{
    extension::{
        metadata_pointer::MetadataPointer, BaseStateWithExtensions, BaseStateWithExtensionsMut,
        ExtensionType, StateWithExtensions, StateWithExtensionsMut,
    },
    state::Mint,
};
use spl_token_metadata_interface::state::TokenMetadata;

const REBUILT_EXTENSIONS: [ExtensionType; 2] =
    [ExtensionType::MetadataPointer, ExtensionType::TokenMetadata];

pub struct RealMint {
    pub account: Account,
    pub base: Mint,
    pub pointer: Option<(Option<Address>, Option<Address>)>,
    pub metadata: Option<TokenMetadata>,
}

fn maybe_null(address: Option<Address>) -> MaybeNull<Address> {
    address.map(MaybeNull::from).unwrap_or_default()
}

/// The real mint moved to `address`: its metadata pointer and its metadata
/// name `address` as the mint, as the devnet test mint does.
pub fn load_real_mint_at(address: &Address) -> RealMint {
    let real = load_real_mint();
    let dump_address = real.metadata.as_ref().map(|metadata| metadata.mint);
    let pointer = real.pointer.map(|(authority, metadata_address)| {
        let moved = metadata_address.map(|current| {
            if Some(current) == dump_address {
                *address
            } else {
                current
            }
        });
        (authority, moved)
    });
    let metadata = real.metadata.map(|metadata| TokenMetadata {
        mint: *address,
        ..metadata
    });
    let data = pack_mint(
        real.account.data.len(),
        &real.base,
        pointer,
        metadata.as_ref(),
    );
    RealMint {
        account: Account {
            data,
            ..real.account
        },
        base: real.base,
        pointer,
        metadata,
    }
}

/// The dumped account as is, with its fields decoded.
pub fn load_real_mint() -> RealMint {
    let (_, account) = fixtures::mint_account();
    assert_eq!(
        account.owner, TOKEN_2022_PROGRAM_ID,
        "dump is not a Token-2022 account"
    );
    let state = StateWithExtensions::<Mint>::unpack(&account.data).expect("valid mint");
    for extension in state.get_extension_types().expect("extension types") {
        assert!(
            REBUILT_EXTENSIONS.contains(&extension),
            "extension `{extension:?}` is not reproduced by the loader"
        );
    }
    let pointer = state
        .get_extension::<MetadataPointer>()
        .ok()
        .map(|pointer| (pointer.authority.get(), pointer.metadata_address.get()));
    let metadata = state.get_variable_len_extension::<TokenMetadata>().ok();
    let base = state.base;
    RealMint {
        account,
        base,
        pointer,
        metadata,
    }
}

fn pack_mint(
    space: usize,
    base: &Mint,
    pointer: Option<(Option<Address>, Option<Address>)>,
    metadata: Option<&TokenMetadata>,
) -> Vec<u8> {
    let mut data = vec![0u8; space];
    let mut state =
        StateWithExtensionsMut::<Mint>::unpack_uninitialized(&mut data).expect("buffer");
    if let Some((authority, metadata_address)) = pointer {
        let extension = state
            .init_extension::<MetadataPointer>(false)
            .expect("pointer fits");
        extension.authority = maybe_null(authority);
        extension.metadata_address = maybe_null(metadata_address);
    }
    if let Some(metadata) = metadata {
        state
            .init_variable_len_extension(metadata, false)
            .expect("metadata fits");
    }
    state.base = *base;
    state.pack_base();
    state.init_account_type().expect("account type");
    data
}

/// `TokenMetadata::tlv_size_of` counts the 12-byte header of a standalone
/// spl-type-length-value entry (8-byte discriminator + 4-byte length).
const SPL_TLV_HEADER_LEN: usize = 12;
/// Inside a Token-2022 account the header is a 2-byte type and a 2-byte length.
const TOKEN_2022_TLV_HEADER_LEN: usize = 4;

/// Exact byte length the rebuilt extensions need, to compare with the RPC `space`.
pub fn expected_len(real: &RealMint) -> usize {
    let fixed = ExtensionType::try_calculate_account_len::<Mint>(&[ExtensionType::MetadataPointer])
        .expect("length");
    let variable = real.metadata.as_ref().map_or(0, |metadata| {
        metadata.tlv_size_of().expect("tlv size") - SPL_TLV_HEADER_LEN + TOKEN_2022_TLV_HEADER_LEN
    });
    fixed + variable
}
