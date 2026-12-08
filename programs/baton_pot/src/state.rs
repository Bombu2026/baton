//! `State` account layout, 41 bytes. Pure bytes.
//!
//! | offset | size | field                            |
//! |--------|------|----------------------------------|
//! | 0      | 1    | tag, always `STATE_TAG`          |
//! | 1      | 8    | last paid day, u64 little endian |
//! | 9      | 32   | current result key               |

pub const STATE_LEN: usize = 41;
pub const STATE_TAG: u8 = 1;
pub const TAG_OFFSET: usize = 0;
pub const LAST_PAID_DAY_OFFSET: usize = 1;
pub const RESULT_KEY_OFFSET: usize = 9;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PotState {
    pub last_paid_day: u64,
    pub result_key: [u8; 32],
}

impl PotState {
    pub const fn initial(result_key: [u8; 32]) -> Self {
        PotState {
            last_paid_day: 0,
            result_key,
        }
    }

    pub const fn with_paid_day(self, day: u64) -> Self {
        PotState {
            last_paid_day: day,
            ..self
        }
    }

    pub const fn with_result_key(self, result_key: [u8; 32]) -> Self {
        PotState { result_key, ..self }
    }
}

pub fn encode(state: &PotState) -> [u8; STATE_LEN] {
    let mut bytes = [0u8; STATE_LEN];
    bytes[TAG_OFFSET] = STATE_TAG;
    bytes[LAST_PAID_DAY_OFFSET..RESULT_KEY_OFFSET]
        .copy_from_slice(&state.last_paid_day.to_le_bytes());
    bytes[RESULT_KEY_OFFSET..STATE_LEN].copy_from_slice(&state.result_key);
    bytes
}

pub fn decode(data: &[u8]) -> Option<PotState> {
    if data.len() != STATE_LEN || data[TAG_OFFSET] != STATE_TAG {
        return None;
    }
    Some(PotState {
        last_paid_day: u64::from_le_bytes(
            data[LAST_PAID_DAY_OFFSET..RESULT_KEY_OFFSET]
                .try_into()
                .ok()?,
        ),
        result_key: data[RESULT_KEY_OFFSET..STATE_LEN].try_into().ok()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::vec::Vec;

    const KEY: [u8; 32] = [7; 32];

    #[test]
    fn round_trips_every_field() {
        for day in [0, 1, 20_794, u64::MAX] {
            let state = PotState {
                last_paid_day: day,
                result_key: KEY,
            };
            assert_eq!(decode(&encode(&state)), Some(state));
        }
    }

    #[test]
    fn layout_is_tag_then_day_then_result_key() {
        let state = PotState {
            last_paid_day: 0x0102_0304_0506_0708,
            result_key: core::array::from_fn(|i| i as u8),
        };
        let bytes = encode(&state);
        assert_eq!(STATE_LEN, 41);
        assert_eq!(bytes[TAG_OFFSET], STATE_TAG);
        assert_eq!(STATE_TAG, 1);
        assert_eq!(LAST_PAID_DAY_OFFSET, 1);
        assert_eq!(RESULT_KEY_OFFSET, 9);
        assert_eq!(bytes[1..9], [8, 7, 6, 5, 4, 3, 2, 1]);
        assert_eq!(bytes[9..41], state.result_key);
    }

    #[test]
    fn initial_state_starts_at_day_zero_with_the_given_key() {
        let bytes = encode(&PotState::initial(KEY));
        assert_eq!(bytes[TAG_OFFSET], STATE_TAG);
        assert_eq!(bytes[LAST_PAID_DAY_OFFSET..RESULT_KEY_OFFSET], [0; 8]);
        assert_eq!(bytes[RESULT_KEY_OFFSET..STATE_LEN], KEY);
    }

    #[test]
    fn updates_return_a_new_state_and_keep_the_other_field() {
        let initial = PotState::initial(KEY);
        let paid = initial.with_paid_day(5);
        let rotated = paid.with_result_key([9; 32]);
        assert_eq!(
            paid,
            PotState {
                last_paid_day: 5,
                result_key: KEY
            }
        );
        assert_eq!(
            rotated,
            PotState {
                last_paid_day: 5,
                result_key: [9; 32]
            }
        );
        assert_eq!(initial, PotState::initial(KEY));
    }

    #[test]
    fn rejects_wrong_tag_or_length() {
        let good = encode(&PotState::initial(KEY));
        let too_long: Vec<u8> = [&good[..], &[0]].concat();
        let mut wrong_tag = good;
        wrong_tag[TAG_OFFSET] = 0;
        assert_eq!(decode(&[]), None);
        assert_eq!(decode(&good[..STATE_LEN - 1]), None);
        assert_eq!(decode(&too_long), None);
        assert_eq!(decode(&wrong_tag), None);
        assert_eq!(decode(&[0; STATE_LEN]), None);
    }

    #[test]
    fn rejects_the_former_nine_byte_layout() {
        assert_eq!(decode(&[STATE_TAG, 0, 0, 0, 0, 0, 0, 0, 0]), None);
    }
}
