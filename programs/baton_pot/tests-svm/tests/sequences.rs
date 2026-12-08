//! Task 4.6 of docs/plan.md under LiteSVM: random donations, clock jumps,
//! payments and rotations with the real Token-2022 program and mint. After
//! every step the invariants 1, 3, 6, 8 and 12 hold on real balances.
//!
//! `PROPTEST_CASES=5000 cargo test --release --test sequences` runs a long session.

use baton_pot::{constants::*, logic::payable_day_at};
use baton_pot_tests_svm::*;
use proptest::prelude::*;
use solana_address::Address;

const WINNERS: usize = 3;
const DEFAULT_CASES: u32 = 32;

#[derive(Clone, Debug)]
enum Signer {
    Current,
    Previous,
    Cold,
}

#[derive(Clone, Debug)]
enum Step {
    Donate(u64),
    Wait(i64),
    Pay {
        day_offset: i8,
        signer: Signer,
        winner: usize,
    },
    Rotate {
        by_cold_key: bool,
        fresh_key: bool,
    },
}

fn step() -> impl Strategy<Value = Step> {
    let signer = prop_oneof![
        6 => Just(Signer::Current),
        1 => Just(Signer::Previous),
        1 => Just(Signer::Cold),
    ];
    prop_oneof![
        3 => (1u64..=1_000_000_000_000).prop_map(Step::Donate),
        3 => prop_oneof![0i64..=120, 0i64..=2 * 86_400].prop_map(Step::Wait),
        5 => (prop_oneof![4 => Just(0i8), 1 => -2i8..=2], signer, 0..WINNERS).prop_map(
            |(day_offset, signer, winner)| Step::Pay { day_offset, signer, winner }
        ),
        2 => (prop::bool::weighted(0.8), prop::bool::weighted(0.8))
            .prop_map(|(by_cold_key, fresh_key)| Step::Rotate { by_cold_key, fresh_key }),
    ]
}

fn cases() -> u32 {
    std::env::var("PROPTEST_CASES")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(DEFAULT_CASES)
}

struct Run {
    env: Env,
    winners: Vec<Address>,
    keys: Vec<Address>,
    now: i64,
    donated: u128,
    pot_sol: u64,
    pot_account_sol: u64,
}

impl Run {
    fn new() -> Self {
        let (mut env, _) = Env::ready(0);
        let winners = (0..WINNERS)
            .map(|i| env.create_ata(&actor(&format!("winner-{i}"))))
            .collect();
        let now = DAY as i64 * 86_400 + 43_200;
        Run {
            pot_sol: env.lamports(&POT_ADDRESS),
            pot_account_sol: env.lamports(&POT_ATA_ADDRESS),
            env,
            winners,
            keys: vec![INITIAL_RESULT_KEY],
            now,
            donated: 0,
        }
    }

    fn signer(&self, signer: &Signer) -> Address {
        match signer {
            Signer::Current => *self.keys.last().unwrap(),
            Signer::Previous => self.keys.iter().rev().nth(1).copied().unwrap_or(COLD_KEY),
            Signer::Cold => COLD_KEY,
        }
    }

    fn paid_out(&self) -> u128 {
        self.winners
            .iter()
            .map(|account| u128::from(self.env.balance(account)))
            .sum()
    }

    fn apply(&mut self, step: &Step) -> Result<(), TestCaseError> {
        let before = self.env.state();
        let pot_before = self.env.balance(&POT_ATA_ADDRESS);
        let paid_before = self.paid_out();
        match step {
            Step::Donate(amount) => {
                self.env.donate("donor", *amount).expect("donation");
                self.donated += u128::from(*amount);
            }
            Step::Wait(seconds) => {
                self.now += seconds;
                self.env.set_time(self.now);
            }
            Step::Pay {
                day_offset,
                signer,
                winner,
            } => {
                let day = payable_day_at(self.now)
                    .unwrap_or(0)
                    .saturating_add_signed(i64::from(*day_offset));
                let key = self.signer(signer);
                let result = self.env.pay_as(&key, day, &self.winners[*winner]);
                let after = self.env.state();
                if result.is_ok() {
                    prop_assert_eq!(key.as_array(), &before.result_key);
                    prop_assert_ne!(key, COLD_KEY);
                    prop_assert!(day > before.last_paid_day);
                    prop_assert_eq!(after, before.with_paid_day(day));
                    prop_assert_eq!(self.env.balance(&POT_ATA_ADDRESS), 0);
                    prop_assert_eq!(self.paid_out(), paid_before + u128::from(pot_before));
                } else {
                    prop_assert_eq!(after, before);
                    prop_assert_eq!(self.env.balance(&POT_ATA_ADDRESS), pot_before);
                }
            }
            Step::Rotate {
                by_cold_key,
                fresh_key,
            } => {
                let signer = if *by_cold_key {
                    COLD_KEY
                } else {
                    self.signer(&Signer::Current)
                };
                let new_key = if *fresh_key {
                    actor(&format!("result-key-{}", self.keys.len()))
                } else {
                    self.signer(&Signer::Current)
                };
                let result = self
                    .env
                    .send(&[rotate_instruction(&signer, true, &new_key)]);
                let after = self.env.state();
                if result.is_ok() {
                    prop_assert_eq!(signer, COLD_KEY);
                    prop_assert_eq!(after, before.with_result_key(*new_key.as_array()));
                    self.keys.push(new_key);
                } else {
                    prop_assert_eq!(after, before);
                }
                prop_assert_eq!(self.env.balance(&POT_ATA_ADDRESS), pot_before);
                prop_assert_eq!(self.paid_out(), paid_before);
            }
        }
        self.check_invariants(before.last_paid_day)
    }

    fn check_invariants(&self, last_paid_before: u64) -> Result<(), TestCaseError> {
        let state = self.env.state();
        // Invariant 12.
        prop_assert_ne!(&state.result_key, COLD_KEY.as_array());
        // Invariant 3.
        prop_assert!(state.last_paid_day >= last_paid_before);
        // Invariants 1 and 6: every donated token is in the pot or with a winner.
        let pot = u128::from(self.env.balance(&POT_ATA_ADDRESS));
        prop_assert_eq!(self.donated, pot + self.paid_out());
        // Invariant 8: the pot account exists and the SOL of `Pot` never moves.
        let account = self
            .env
            .svm
            .get_account(&POT_ATA_ADDRESS)
            .expect("pot account");
        prop_assert_eq!(account.owner, TOKEN_2022_PROGRAM_ID);
        prop_assert_eq!(account.lamports, self.pot_account_sol);
        prop_assert_eq!(self.env.lamports(&POT_ADDRESS), self.pot_sol);
        Ok(())
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(cases()))]

    #[test]
    fn invariants_hold_under_litesvm(steps in prop::collection::vec(step(), 1..30)) {
        let mut run = Run::new();
        for step in &steps {
            run.apply(step)?;
        }
    }
}
