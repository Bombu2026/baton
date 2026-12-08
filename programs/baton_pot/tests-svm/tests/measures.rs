//! The two measures the plan expects: binary size and compute units of `pay`.
//! Run with `cargo test --test measures -- --nocapture` to see the numbers.

use baton_pot::instruction::MAX_MEMO_LEN;
use baton_pot_tests_svm::*;

/// docs/architecture.md §14.2: Pinocchio wins if the binary stays under 40 KiB.
const SIZE_LIMIT_BYTES: u64 = 40 * 1024;
/// Default budget of one instruction, minus the 30 % margin of research/plan/onchain.md.
const PAY_CU_LIMIT: u64 = 200_000 * 7 / 10;
const POT: u64 = 1_000_000;

#[test]
fn binary_stays_under_40_kib() {
    let size = std::fs::metadata(program_so())
        .expect("run cargo build-sbf first")
        .len();
    println!(
        "baton_pot.so: {size} bytes ({:.1} KiB)",
        size as f64 / 1024.0
    );
    assert!(size <= SIZE_LIMIT_BYTES);
}

#[test]
fn pay_compute_units() {
    let (mut env, winner_account) = Env::ready(POT);
    env.set_time(window(DAY).0);
    let meta = env.pay(DAY, &winner_account).expect("paid");
    println!(
        "pay, {}-byte memo: {} CU",
        MEMO.len(),
        meta.compute_units_consumed
    );
    assert!(meta.compute_units_consumed <= PAY_CU_LIMIT);
}

#[test]
fn pay_compute_units_worst_case() {
    let (mut env, winner_account) = Env::ready(POT);
    env.require_memos(&winner_account, &actor("winner"));
    env.set_time(window(DAY).0);
    let memo = vec![b'x'; MAX_MEMO_LEN];
    let instruction = PayAccounts::to(winner_account).instruction(DAY, &memo);
    let meta = env.send(&[instruction]).expect("paid");
    println!(
        "pay, {MAX_MEMO_LEN}-byte memo, MemoTransfer: {} CU",
        meta.compute_units_consumed
    );
    assert!(meta.compute_units_consumed <= PAY_CU_LIMIT);
}

#[test]
fn init_compute_units() {
    let mut env = Env::new();
    let meta = env.init().expect("init");
    println!("init: {} CU", meta.compute_units_consumed);
}

#[test]
fn rotate_compute_units() {
    let (mut env, _) = Env::ready(POT);
    let meta = env.rotate(&actor("measured-result-key")).expect("rotated");
    println!("rotate: {} CU", meta.compute_units_consumed);
}

/// No assertion: the CU of `pay` by memo length, to size `MAX_MEMO_LEN` and
/// the compute budget of the automate.
#[test]
fn pay_compute_units_by_memo_length() {
    for memo_transfer in [false, true] {
        for len in [45, 128, 200, MAX_MEMO_LEN] {
            let (mut env, winner_account) = Env::ready(POT);
            if memo_transfer {
                env.require_memos(&winner_account, &actor("winner"));
            }
            env.set_time(window(DAY).0);
            let memo = vec![b'x'; len];
            let instruction = PayAccounts::to(winner_account).instruction(DAY, &memo);
            let meta = env.send(&[instruction]).expect("paid");
            println!(
                "pay, memo {len:>3} bytes, MemoTransfer {memo_transfer}: {} CU",
                meta.compute_units_consumed
            );
        }
    }
}

/// The security.txt of the binary under test, found between its markers.
#[test]
fn security_txt_is_embedded_in_the_binary() {
    const BEGIN: &[u8] = b"=======BEGIN SECURITY.TXT V1=======\0";
    const END: &[u8] = b"=======END SECURITY.TXT V1=======\0";
    let binary = std::fs::read(program_so()).expect("run cargo build-sbf first");
    let start = binary
        .windows(BEGIN.len())
        .position(|window| window == BEGIN)
        .expect("security.txt begin marker")
        + BEGIN.len();
    let length = binary[start..]
        .windows(END.len())
        .position(|window| window == END)
        .expect("security.txt end marker");
    let body = std::str::from_utf8(&binary[start..start + length]).expect("UTF-8");
    let fields: Vec<&str> = body.split('\0').filter(|part| !part.is_empty()).collect();
    let field = |name: &str| {
        fields
            .chunks(2)
            .find(|pair| pair[0] == name)
            .map(|pair| pair[1])
    };
    println!("security.txt: {fields:?}");
    assert_eq!(field("name"), Some("baton_pot"));
    if cfg!(feature = "devnet") {
        assert_eq!(
            field("contacts"),
            Some("link:https://github.com/Bombu2026/baton")
        );
    }
}
