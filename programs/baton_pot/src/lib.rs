//! baton_pot, stage 1: a frozen pot that pays the whole $BATON balance once per
//! day, on the order of a single result key, inside a fixed time window.
//! See docs/architecture.md §4.

#![cfg_attr(not(test), no_std)]

pub mod constants;
pub mod error;
pub mod instruction;
pub mod logic;
pub mod processor;
pub mod state;
pub mod token;

/// Accounts beyond this count are dropped by the entrypoint, so an instruction
/// with too many accounts fails the exact-count checks.
const MAX_ACCOUNTS: usize = 9;

pinocchio::program_entrypoint!(processor::process_instruction, MAX_ACCOUNTS);
pinocchio::no_allocator!();
pinocchio::nostd_panic_handler!();

#[cfg(feature = "devnet")]
solana_security_txt::security_txt! {
    name: "baton_pot",
    project_url: "https://github.com/Bombu2026/baton",
    contacts: "link:https://github.com/Bombu2026/baton",
    policy: "https://github.com/Bombu2026/baton",
    preferred_languages: "fr,en",
    source_code: "https://github.com/Bombu2026/baton",
    auditors: "None"
}

// Fields marked "placeholder" block the `mainnet` build (see `constants.rs`).
// Fill them before the deployable build.
#[cfg(not(feature = "devnet"))]
solana_security_txt::security_txt! {
    name: "baton_pot",
    project_url: "placeholder: project URL",
    contacts: "placeholder: contacts",
    policy: "placeholder: security policy URL",
    preferred_languages: "fr,en",
    source_code: "placeholder: public repository URL",
    auditors: "None"
}
