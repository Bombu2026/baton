//! The tests run against a byte-exact rebuild of the real mint, not a mint made
//! up for the occasion. These checks need no program binary.

use baton_pot::constants::{DEVNET, MAINNET, MINT_DECIMALS, TOKEN_2022_PROGRAM_ID};
use baton_pot_tests_svm::{
    fixtures,
    mint::{expected_len, load_real_mint, load_real_mint_at},
};
use solana_program_option::COption;
use spl_token_2022_interface::{
    extension::{
        metadata_pointer::MetadataPointer, BaseStateWithExtensions, ExtensionType,
        StateWithExtensions,
    },
    state::Mint,
};
use spl_token_metadata_interface::state::TokenMetadata;

/// The rebuild the devnet test mint relies on reproduces the dumped mainnet
/// account byte for byte when the mint stays at its own address.
#[test]
fn rebuilt_mint_is_byte_identical_to_the_mainnet_dump() {
    let (address, dumped) = fixtures::mint_account();
    assert_eq!(address, MAINNET.mint);
    let rebuilt = load_real_mint_at(&MAINNET.mint).account;
    assert_eq!(rebuilt.data, dumped.data);
    assert_eq!(rebuilt, dumped);
}

#[test]
fn rebuilt_mint_fills_exactly_the_rpc_space() {
    let real = load_real_mint();
    assert_eq!(real.account.data.len(), 364);
    assert_eq!(expected_len(&real), 364);
    assert_eq!(real.account.owner, TOKEN_2022_PROGRAM_ID);
    assert_eq!(real.account.lamports, 11_604_026_452);
}

#[test]
fn rebuilt_mint_unpacks_with_the_dump_values() {
    let real = load_real_mint();
    let state = StateWithExtensions::<Mint>::unpack(&real.account.data).expect("valid mint");
    assert_eq!(state.base.decimals, MINT_DECIMALS);
    assert_eq!(state.base.supply, 998_687_096_822_089);
    assert_eq!(state.base.mint_authority, COption::None);
    assert_eq!(state.base.freeze_authority, COption::None);
    assert!(state.base.is_initialized);
    assert_eq!(
        state.get_extension_types().unwrap(),
        vec![ExtensionType::MetadataPointer, ExtensionType::TokenMetadata]
    );
    let pointer = state.get_extension::<MetadataPointer>().unwrap();
    assert_eq!(pointer.authority.get(), None);
    assert_eq!(pointer.metadata_address.get(), Some(MAINNET.mint));
    let metadata = state.get_variable_len_extension::<TokenMetadata>().unwrap();
    assert_eq!(metadata.name, "baton");
    assert_eq!(metadata.symbol, "baton");
    assert_eq!(metadata.mint, MAINNET.mint);
    assert_eq!(metadata.update_authority.get(), None);
}

#[test]
fn mint_has_no_extension_that_could_block_or_tax_a_transfer() {
    let real = load_real_mint();
    let state = StateWithExtensions::<Mint>::unpack(&real.account.data).unwrap();
    let risky = [
        ExtensionType::TransferFeeConfig,
        ExtensionType::TransferHook,
        ExtensionType::PermanentDelegate,
        ExtensionType::NonTransferable,
        ExtensionType::DefaultAccountState,
        ExtensionType::MintCloseAuthority,
        ExtensionType::Pausable,
        ExtensionType::ConfidentialTransferMint,
    ];
    let present = state.get_extension_types().unwrap();
    for extension in risky {
        assert!(!present.contains(&extension), "{extension:?} present");
    }
}

#[test]
fn devnet_mint_is_the_real_mint_pointing_to_its_own_address() {
    let real = load_real_mint();
    let moved = load_real_mint_at(&DEVNET.mint);
    assert_eq!(moved.account.data.len(), real.account.data.len());
    assert_eq!(moved.account.owner, TOKEN_2022_PROGRAM_ID);
    let state = StateWithExtensions::<Mint>::unpack(&moved.account.data).expect("valid mint");
    assert_eq!(state.base, real.base);
    assert_eq!(state.base.mint_authority, COption::None);
    assert_eq!(state.base.freeze_authority, COption::None);
    assert_eq!(
        state.get_extension_types().unwrap(),
        vec![ExtensionType::MetadataPointer, ExtensionType::TokenMetadata]
    );
    let pointer = state.get_extension::<MetadataPointer>().unwrap();
    assert_eq!(pointer.authority.get(), None);
    assert_eq!(pointer.metadata_address.get(), Some(DEVNET.mint));
    let metadata = state.get_variable_len_extension::<TokenMetadata>().unwrap();
    assert_eq!(metadata.mint, DEVNET.mint);
    assert_eq!(metadata.update_authority.get(), None);
    assert_eq!(metadata.name, "baton");
}
