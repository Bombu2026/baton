//! Instruction data layout. Pure parsing, no Solana dependency.
//!
//! - `init`: `[0]`, nothing else.
//! - `pay`: `[1] ++ day (u64 LE) ++ memo (1 to MAX_MEMO_LEN bytes)`.
//! - `rotate`: `[2] ++ new result key (32 bytes)`, nothing else.

pub const INIT_DISCRIMINATOR: u8 = 0;
pub const PAY_DISCRIMINATOR: u8 = 1;
pub const ROTATE_DISCRIMINATOR: u8 = 2;
pub const MAX_MEMO_LEN: usize = 256;

pub const INIT_DATA_LEN: usize = 1;
pub const DAY_OFFSET: usize = 1;
pub const MEMO_OFFSET: usize = DAY_OFFSET + DAY_LEN;
pub const PAY_MIN_DATA_LEN: usize = MEMO_OFFSET + 1;
pub const PAY_MAX_DATA_LEN: usize = MEMO_OFFSET + MAX_MEMO_LEN;
pub const NEW_RESULT_KEY_OFFSET: usize = 1;
pub const ROTATE_DATA_LEN: usize = NEW_RESULT_KEY_OFFSET + KEY_LEN;

const DAY_LEN: usize = 8;
const KEY_LEN: usize = 32;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PotInstruction<'a> {
    Init,
    Pay { day: u64, memo: &'a [u8] },
    Rotate { new_result_key: [u8; KEY_LEN] },
}

pub fn parse(data: &[u8]) -> Option<PotInstruction<'_>> {
    let (discriminator, rest) = data.split_first()?;
    match *discriminator {
        INIT_DISCRIMINATOR if rest.is_empty() => Some(PotInstruction::Init),
        PAY_DISCRIMINATOR => parse_pay(rest),
        ROTATE_DISCRIMINATOR => parse_rotate(rest),
        _ => None,
    }
}

fn parse_rotate(rest: &[u8]) -> Option<PotInstruction<'_>> {
    let new_result_key = rest.try_into().ok()?;
    Some(PotInstruction::Rotate { new_result_key })
}

fn parse_pay(rest: &[u8]) -> Option<PotInstruction<'_>> {
    if rest.len() < DAY_LEN {
        return None;
    }
    let (day_bytes, memo) = rest.split_at(DAY_LEN);
    if memo.is_empty() || memo.len() > MAX_MEMO_LEN {
        return None;
    }
    let day = u64::from_le_bytes(day_bytes.try_into().ok()?);
    Some(PotInstruction::Pay { day, memo })
}

#[cfg(test)]
mod tests {
    extern crate std;
    use super::*;
    use std::vec::Vec;

    fn pay_data(day: u64, memo: &[u8]) -> Vec<u8> {
        [&[PAY_DISCRIMINATOR][..], &day.to_le_bytes(), memo].concat()
    }

    #[test]
    fn parses_init_without_parameter() {
        assert_eq!(parse(&[INIT_DISCRIMINATOR]), Some(PotInstruction::Init));
    }

    #[test]
    fn rejects_init_with_any_parameter() {
        assert_eq!(parse(&[INIT_DISCRIMINATOR, 0]), None);
        assert_eq!(parse(&[INIT_DISCRIMINATOR, 1, 2, 3]), None);
    }

    #[test]
    fn rejects_empty_data_and_unknown_discriminator() {
        assert_eq!(parse(&[]), None);
        assert_eq!(parse(&[255, 0, 0]), None);
        for discriminator in 3..=u8::MAX {
            let long_enough = [&[discriminator][..], &[0; 40]].concat();
            assert_eq!(parse(&[discriminator]), None);
            assert_eq!(parse(&long_enough), None);
        }
    }

    fn rotate_data(key: &[u8]) -> Vec<u8> {
        [&[ROTATE_DISCRIMINATOR][..], key].concat()
    }

    #[test]
    fn data_lengths_match_the_layout() {
        assert_eq!(INIT_DATA_LEN, 1);
        assert_eq!((DAY_OFFSET, MEMO_OFFSET), (1, 9));
        assert_eq!((PAY_MIN_DATA_LEN, PAY_MAX_DATA_LEN), (10, 265));
        assert_eq!((NEW_RESULT_KEY_OFFSET, ROTATE_DATA_LEN), (1, 33));
        assert_eq!(ROTATE_DISCRIMINATOR, 2);
    }

    #[test]
    fn parses_rotate_with_exactly_one_key() {
        let key: [u8; 32] = core::array::from_fn(|i| 255 - i as u8);
        assert_eq!(
            parse(&rotate_data(&key)),
            Some(PotInstruction::Rotate {
                new_result_key: key
            })
        );
    }

    #[test]
    fn rejects_rotate_with_truncated_or_extra_bytes() {
        for len in (0..32).chain([33, 34, 64]) {
            assert_eq!(
                parse(&rotate_data(&vec![7; len])),
                None,
                "key of {len} bytes"
            );
        }
    }

    #[test]
    fn rotate_parsing_leaves_key_checks_to_the_processor() {
        assert_eq!(
            parse(&rotate_data(&[0; 32])),
            Some(PotInstruction::Rotate {
                new_result_key: [0; 32]
            })
        );
    }

    #[test]
    fn parses_pay_day_and_memo() {
        let data = pay_data(20_794, b"day=20794");
        assert_eq!(
            parse(&data),
            Some(PotInstruction::Pay {
                day: 20_794,
                memo: b"day=20794"
            })
        );
    }

    #[test]
    fn rejects_pay_without_memo() {
        assert_eq!(parse(&pay_data(1, b"")), None);
    }

    #[test]
    fn rejects_pay_with_truncated_day() {
        assert_eq!(parse(&[PAY_DISCRIMINATOR, 1, 2, 3]), None);
        assert_eq!(parse(&[PAY_DISCRIMINATOR]), None);
    }

    #[test]
    fn memo_is_capped_at_256_bytes() {
        assert_eq!(MAX_MEMO_LEN, 256);
        assert!(parse(&pay_data(1, &[b'a'; 256])).is_some());
        assert_eq!(parse(&pay_data(1, &[b'a'; 257])), None);
    }

    #[test]
    fn accepts_memo_at_max_length_and_rejects_one_more() {
        let max = [b'a'; MAX_MEMO_LEN];
        let too_long = [b'a'; MAX_MEMO_LEN + 1];
        assert!(parse(&pay_data(1, &max)).is_some());
        assert_eq!(parse(&pay_data(1, &too_long)), None);
    }

    #[test]
    fn keeps_memo_bytes_untouched_including_unicode() {
        let memo = "jour 20794 · gagnant ✓ 🏆".as_bytes();
        assert_eq!(
            parse(&pay_data(u64::MAX, memo)),
            Some(PotInstruction::Pay {
                day: u64::MAX,
                memo
            })
        );
    }
}
