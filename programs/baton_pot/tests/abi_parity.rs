//! `abi.json` is the source of truth for the TypeScript client. This test
//! fails when the file and the Rust code diverge, in two steps:
//! - the tables below must describe what the processors actually enforce;
//! - `abi.json` must equal the JSON built from these tables and the constants.

mod common;

use baton_pot::{
    instruction::*,
    logic::{PAYOUT_DELAY_SECONDS, PAYOUT_WINDOW_SECONDS, SECONDS_PER_DAY},
    state::{LAST_PAID_DAY_OFFSET, RESULT_KEY_OFFSET, STATE_TAG, TAG_OFFSET},
};
use common::*;
use serde_json::{json, Value};

const ABI_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/abi.json");

/// Where an account address comes from. `None` means the caller picks it.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Source {
    Free,
    State,
    Pot,
    PotTokenAccount,
    Mint,
    ColdKey,
    ResultKeyInState,
    NewResultKeyInData,
    Token2022,
    Memo,
    System,
}

impl Source {
    fn tag(self) -> Value {
        match self {
            Source::Free => Value::Null,
            Source::State => json!("state"),
            Source::Pot => json!("pot"),
            Source::PotTokenAccount => json!("potTokenAccount"),
            Source::Mint => json!("mint"),
            Source::ColdKey => json!("coldKey"),
            Source::ResultKeyInState => json!("state.resultKey"),
            Source::NewResultKeyInData => json!("data.newResultKey"),
            Source::Token2022 => json!("token2022Program"),
            Source::Memo => json!("memoProgram"),
            Source::System => json!("systemProgram"),
        }
    }

    fn address(self) -> Option<Address> {
        match self {
            Source::Free => None,
            Source::State => Some(STATE_ADDRESS),
            Source::Pot => Some(POT_ADDRESS),
            Source::PotTokenAccount => Some(POT_ATA_ADDRESS),
            Source::Mint => Some(MINT),
            Source::ColdKey => Some(COLD_KEY),
            Source::ResultKeyInState => Some(INITIAL_RESULT_KEY),
            Source::NewResultKeyInData => Some(fresh_key()),
            Source::Token2022 => Some(TOKEN_2022_PROGRAM_ID),
            Source::Memo => Some(MEMO_PROGRAM_ID),
            Source::System => Some(SYSTEM_PROGRAM_ID),
        }
    }
}

struct Role {
    name: &'static str,
    signer: bool,
    writable: bool,
    source: Source,
}

const fn role(name: &'static str, signer: bool, writable: bool, source: Source) -> Role {
    Role {
        name,
        signer,
        writable,
        source,
    }
}

const INIT_ACCOUNTS: [Role; 3] = [
    role("payer", true, true, Source::Free),
    role("state", false, true, Source::State),
    role("systemProgram", false, false, Source::System),
];

const PAY_ACCOUNTS: [Role; 8] = [
    role("resultKey", true, false, Source::ResultKeyInState),
    role("state", false, true, Source::State),
    role("pot", false, false, Source::Pot),
    role("potTokenAccount", false, true, Source::PotTokenAccount),
    role("destination", false, true, Source::Free),
    role("mint", false, false, Source::Mint),
    role("token2022Program", false, false, Source::Token2022),
    role("memoProgram", false, false, Source::Memo),
];

const ROTATE_ACCOUNTS: [Role; 3] = [
    role("coldKey", true, false, Source::ColdKey),
    role("state", false, true, Source::State),
    role("newResultKey", true, false, Source::NewResultKeyInData),
];

/// The key the tables rotate to.
fn fresh_key() -> Address {
    label("fresh")
}

fn accounts_json(roles: &[Role]) -> Value {
    roles
        .iter()
        .map(|r| {
            json!({
                "name": r.name,
                "signer": r.signer,
                "writable": r.writable,
                "address": r.source.tag(),
            })
        })
        .collect()
}

fn field(name: &str, kind: &str, offset: usize, size: usize) -> Value {
    json!({ "name": name, "type": kind, "offset": offset, "size": size })
}

fn instructions_json() -> Value {
    json!([
        {
            "name": "init",
            "discriminator": INIT_DISCRIMINATOR,
            "data": {
                "minLen": INIT_DATA_LEN,
                "maxLen": INIT_DATA_LEN,
                "fields": [field("discriminator", "u8", 0, 1)],
            },
            "accounts": accounts_json(&INIT_ACCOUNTS),
        },
        {
            "name": "pay",
            "discriminator": PAY_DISCRIMINATOR,
            "data": {
                "minLen": PAY_MIN_DATA_LEN,
                "maxLen": PAY_MAX_DATA_LEN,
                "fields": [
                    field("discriminator", "u8", 0, 1),
                    field("day", "u64le", DAY_OFFSET, MEMO_OFFSET - DAY_OFFSET),
                    {
                        "name": "memo",
                        "type": "bytes",
                        "offset": MEMO_OFFSET,
                        "minSize": 1,
                        "maxSize": MAX_MEMO_LEN,
                        "note": "rest of the data, UTF-8 checked by the Memo program",
                    },
                ],
            },
            "accounts": accounts_json(&PAY_ACCOUNTS),
            "destination": "Token-2022 account of the mint, not held by pot",
        },
        {
            "name": "rotate",
            "discriminator": ROTATE_DISCRIMINATOR,
            "data": {
                "minLen": ROTATE_DATA_LEN,
                "maxLen": ROTATE_DATA_LEN,
                "fields": [
                    field("discriminator", "u8", 0, 1),
                    field("newResultKey", "pubkey", NEW_RESULT_KEY_OFFSET, 32),
                ],
            },
            "accounts": accounts_json(&ROTATE_ACCOUNTS),
            "newResultKey": "not the null key, not the cold key, not the current result key; equal to the co-signing newResultKey account",
        },
    ])
}

fn cluster_json(cluster: &Cluster) -> Value {
    json!({
        "placeholderKeys": cluster.uses_placeholder_keys(),
        "programId": cluster.program_id.to_string(),
        "mint": cluster.mint.to_string(),
        "initialResultKey": cluster.initial_result_key.to_string(),
        "coldKey": cluster.cold_key.to_string(),
        "pot": { "address": cluster.pot_address.to_string(), "bump": cluster.pot_bump },
        "state": { "address": cluster.state_address.to_string(), "bump": cluster.state_bump },
        "potTokenAccount": cluster.pot_ata_address.to_string(),
    })
}

fn seed_json(seed: &[u8]) -> Value {
    json!({
        "utf8": std::str::from_utf8(seed).unwrap(),
        "hex": seed.iter().map(|b| format!("{b:02x}")).collect::<String>(),
    })
}

fn expected_abi() -> Value {
    json!({
        "program": "baton_pot",
        "abiVersion": 1,
        "note": "Checked against the Rust code by programs/baton_pot/tests/abi_parity.rs. Change both together.",
        "errorEncoding": "InstructionError::Custom(code)",
        "clusters": {
            "mainnet": cluster_json(&MAINNET),
            "devnet": cluster_json(&DEVNET),
        },
        "programs": {
            "token2022Program": TOKEN_2022_PROGRAM_ID.to_string(),
            "memoProgram": MEMO_PROGRAM_ID.to_string(),
            "systemProgram": SYSTEM_PROGRAM_ID.to_string(),
            "associatedTokenProgram": ASSOCIATED_TOKEN_PROGRAM_ID.to_string(),
        },
        "mintDecimals": MINT_DECIMALS,
        "pdas": {
            "pot": { "seeds": [seed_json(POT_SEED)], "programId": "programId" },
            "state": { "seeds": [seed_json(STATE_SEED)], "programId": "programId" },
            "potTokenAccount": {
                "seeds": ["pot", "token2022Program", "mint"],
                "programId": "associatedTokenProgram",
            },
        },
        "addressSources": {
            "null": "chosen by the caller",
            "state.resultKey": "read from the State account at runtime",
            "data.newResultKey": "the newResultKey field of the instruction data",
            "other": "key of the cluster entry or of `programs`",
        },
        "instructions": instructions_json(),
        "accounts": {
            "state": {
                "size": STATE_LEN,
                "owner": "programId",
                "fields": [
                    {
                        "name": "tag",
                        "type": "u8",
                        "offset": TAG_OFFSET,
                        "size": 1,
                        "value": STATE_TAG,
                    },
                    field(
                        "lastPaidDay",
                        "u64le",
                        LAST_PAID_DAY_OFFSET,
                        RESULT_KEY_OFFSET - LAST_PAID_DAY_OFFSET,
                    ),
                    field("resultKey", "pubkey", RESULT_KEY_OFFSET, STATE_LEN - RESULT_KEY_OFFSET),
                ],
            },
        },
        "time": {
            "secondsPerDay": SECONDS_PER_DAY,
            "payoutDelaySeconds": PAYOUT_DELAY_SECONDS,
            "payoutWindowSeconds": PAYOUT_WINDOW_SECONDS,
            "rule": "day d pays when (d+1)*secondsPerDay + payoutDelaySeconds <= clock < that + payoutWindowSeconds, and d > lastPaidDay",
        },
        "errors": PotError::ALL
            .iter()
            .map(|e| json!({ "code": *e as u32, "name": e.name() }))
            .collect::<Value>(),
    })
}

#[test]
fn abi_json_matches_the_rust_code() {
    let expected = expected_abi();
    let pretty = serde_json::to_string_pretty(&expected).unwrap();
    let raw = std::fs::read_to_string(ABI_PATH)
        .unwrap_or_else(|error| panic!("{ABI_PATH} is missing ({error}). Expected:\n{pretty}"));
    let file: Value = serde_json::from_str(&raw).expect("abi.json is valid JSON");
    assert!(
        file == expected,
        "abi.json diverges from the Rust code. Expected:\n{pretty}"
    );
}

// --- the tables describe what the processors enforce ---------------------------

fn specs_from(roles: &[Role], base: &[Spec]) -> Vec<Spec> {
    assert_eq!(roles.len(), base.len());
    roles
        .iter()
        .zip(base)
        .map(|(role, spec)| Spec {
            address: role
                .source
                .address()
                .unwrap_or_else(|| spec.address.clone()),
            signer: role.signer,
            writable: role.writable,
            ..spec.clone()
        })
        .collect()
}

fn resized(specs: &[Spec], count: usize) -> Vec<Spec> {
    (0..count)
        .map(|i| {
            specs
                .get(i)
                .cloned()
                .unwrap_or_else(|| Spec::new(label("extra"), SYSTEM_PROGRAM_ID))
        })
        .collect()
}

fn check_table<T: core::fmt::Debug>(
    name: &str,
    roles: &[Role],
    specs: &[Spec],
    call: impl Fn(&[Spec]) -> Result<T, ProgramError>,
    signer_errors: &[PotError],
) {
    let mut signer_errors = signer_errors.iter();
    for count in [roles.len() - 1, roles.len() + 1] {
        assert_eq!(
            call(&resized(specs, count)).unwrap_err(),
            PotError::WrongAccountCount.into(),
            "{name}: {count} accounts"
        );
    }
    for (index, role) in roles.iter().enumerate() {
        if role.signer {
            let unsigned = with(
                specs,
                index,
                Spec {
                    signer: false,
                    ..specs[index].clone()
                },
            );
            let expected = *signer_errors.next().expect("one error per signer");
            assert_eq!(
                call(&unsigned).unwrap_err(),
                expected.into(),
                "{name}: {} must sign",
                role.name
            );
        }
        if role.source.address().is_some() {
            let impostor = with(
                specs,
                index,
                Spec {
                    address: label("impostor"),
                    ..specs[index].clone()
                },
            );
            assert!(
                call(&impostor).is_err(),
                "{name}: {} is not checked",
                role.name
            );
        }
    }
}

#[test]
fn pay_table_matches_the_processor() {
    let specs = specs_from(&PAY_ACCOUNTS, &pay_specs(0, POT_BALANCE));
    let call = |specs: &[Spec]| pay_at(specs, DAY, open()).result;
    assert_eq!(call(&specs), Ok(POT_BALANCE));
    check_table(
        "pay",
        &PAY_ACCOUNTS,
        &specs,
        call,
        &[PotError::ResultKeyNotSigner],
    );
    let read_only_state = with(
        &specs,
        STATE_INDEX,
        Spec {
            writable: false,
            ..specs[STATE_INDEX].clone()
        },
    );
    assert_eq!(call(&read_only_state), err(PotError::StateNotWritable));
}

#[test]
fn rotate_table_matches_the_processor() {
    let specs = specs_from(
        &ROTATE_ACCOUNTS,
        &rotate_specs(state_data(0, &INITIAL_RESULT_KEY), &fresh_key()),
    );
    let call = |specs: &[Spec]| rotate_to(specs, &fresh_key()).result;
    assert_eq!(call(&specs), Ok(()));
    check_table(
        "rotate",
        &ROTATE_ACCOUNTS,
        &specs,
        call,
        &[PotError::ColdKeyNotSigner, PotError::NewResultKeyNotSigner],
    );
    let read_only_state = with(
        &specs,
        STATE_INDEX,
        Spec {
            writable: false,
            ..specs[STATE_INDEX].clone()
        },
    );
    assert_eq!(call(&read_only_state), err(PotError::StateNotWritable));
}

#[test]
fn init_table_matches_the_processor() {
    let specs = specs_from(&INIT_ACCOUNTS, &init_specs());
    check_table(
        "init",
        &INIT_ACCOUNTS,
        &specs,
        init_with,
        &[PotError::PayerNotSigner],
    );
}

#[test]
fn data_layouts_match_the_parser() {
    let instructions = instructions_json();
    for instruction in instructions.as_array().unwrap() {
        let discriminator = instruction["discriminator"].as_u64().unwrap() as u8;
        let min = instruction["data"]["minLen"].as_u64().unwrap() as usize;
        let max = instruction["data"]["maxLen"].as_u64().unwrap() as usize;
        let data = |len: usize| [&[discriminator][..], &vec![b'a'; len - 1]].concat();
        assert!(parse(&data(min)).is_some(), "{instruction}");
        assert!(parse(&data(max)).is_some(), "{instruction}");
        assert!(parse(&data(max + 1)).is_none(), "{instruction}");
        if min > 1 {
            assert!(parse(&data(min - 1)).is_none(), "{instruction}");
        }
    }

    let mut pay = vec![PAY_DISCRIMINATOR; PAY_MIN_DATA_LEN];
    pay[DAY_OFFSET..MEMO_OFFSET].copy_from_slice(&0x0102_0304_0506_0708u64.to_le_bytes());
    pay[MEMO_OFFSET] = b'm';
    assert_eq!(
        parse(&pay),
        Some(PotInstruction::Pay {
            day: 0x0102_0304_0506_0708,
            memo: b"m"
        })
    );

    let key: [u8; 32] = core::array::from_fn(|i| i as u8 + 1);
    let mut rotate = vec![ROTATE_DISCRIMINATOR; ROTATE_DATA_LEN];
    rotate[NEW_RESULT_KEY_OFFSET..].copy_from_slice(&key);
    assert_eq!(
        parse(&rotate),
        Some(PotInstruction::Rotate {
            new_result_key: key
        })
    );
}

#[test]
fn state_layout_matches_the_encoder() {
    let value = PotState {
        last_paid_day: 0x1122_3344_5566_7788,
        result_key: core::array::from_fn(|i| 200 - i as u8),
    };
    let bytes = state::encode(&value);
    assert_eq!(bytes.len(), STATE_LEN);
    assert_eq!(bytes[TAG_OFFSET], STATE_TAG);
    assert_eq!(
        u64::from_le_bytes(
            bytes[LAST_PAID_DAY_OFFSET..RESULT_KEY_OFFSET]
                .try_into()
                .unwrap()
        ),
        value.last_paid_day
    );
    assert_eq!(bytes[RESULT_KEY_OFFSET..], value.result_key);
}
