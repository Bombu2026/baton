use pinocchio::error::ProgramError;

use crate::logic::{PayRejection, RotateRejection};

/// Declares `PotError` and its complete list in one place, so the list and the
/// names published in `abi.json` cannot miss a variant.
macro_rules! pot_errors {
    ($($name:ident = $code:literal,)*) => {
        /// Custom error codes. Values are part of the public interface: never renumber.
        #[derive(Clone, Copy, Debug, PartialEq, Eq)]
        #[repr(u32)]
        pub enum PotError {
            $($name = $code,)*
        }

        impl PotError {
            pub const ALL: &'static [PotError] = &[$(PotError::$name,)*];

            pub const fn name(self) -> &'static str {
                match self {
                    $(PotError::$name => stringify!($name),)*
                }
            }
        }
    };
}

pot_errors! {
    WrongProgramId = 0,
    InvalidInstruction = 1,
    NotResultKey = 2,
    ResultKeyNotSigner = 3,
    WrongState = 4,
    WrongPot = 5,
    WrongPotTokenAccount = 6,
    WrongMint = 7,
    WrongTokenProgram = 8,
    WrongMemoProgram = 9,
    WrongSystemProgram = 10,
    DestinationIsPot = 11,
    DayAlreadyPaid = 12,
    DayOutOfRange = 13,
    TooEarly = 14,
    TooLate = 15,
    EmptyPot = 16,
    AlreadyInitialized = 17,
    PayerNotSigner = 18,
    StateNotWritable = 19,
    WrongAccountCount = 20,
    NotColdKey = 21,
    ColdKeyNotSigner = 22,
    NullResultKey = 23,
    ResultKeyIsColdKey = 24,
    UnchangedResultKey = 25,
    WrongDestination = 26,
    NewResultKeyNotSigner = 27,
    NewResultKeyMismatch = 28,
}

impl From<PotError> for ProgramError {
    fn from(error: PotError) -> Self {
        ProgramError::Custom(error as u32)
    }
}

impl From<PayRejection> for PotError {
    fn from(rejection: PayRejection) -> Self {
        match rejection {
            PayRejection::DayAlreadyPaid => PotError::DayAlreadyPaid,
            PayRejection::DayOutOfRange => PotError::DayOutOfRange,
            PayRejection::TooEarly => PotError::TooEarly,
            PayRejection::TooLate => PotError::TooLate,
        }
    }
}

impl From<RotateRejection> for PotError {
    fn from(rejection: RotateRejection) -> Self {
        match rejection {
            RotateRejection::NullKey => PotError::NullResultKey,
            RotateRejection::ColdKey => PotError::ResultKeyIsColdKey,
            RotateRejection::Unchanged => PotError::UnchangedResultKey,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn errors_map_to_stable_custom_codes() {
        assert_eq!(
            ProgramError::from(PotError::WrongProgramId),
            ProgramError::Custom(0)
        );
        assert_eq!(
            ProgramError::from(PotError::TooLate),
            ProgramError::Custom(15)
        );
        assert_eq!(
            ProgramError::from(PotError::StateNotWritable),
            ProgramError::Custom(19)
        );
    }

    #[test]
    fn rotation_errors_are_appended_after_the_existing_codes() {
        let appended = [
            (PotError::NotColdKey, 21),
            (PotError::ColdKeyNotSigner, 22),
            (PotError::NullResultKey, 23),
            (PotError::ResultKeyIsColdKey, 24),
            (PotError::UnchangedResultKey, 25),
            (PotError::WrongDestination, 26),
        ];
        for (error, code) in appended {
            assert_eq!(ProgramError::from(error), ProgramError::Custom(code));
        }
    }

    #[test]
    fn co_signature_errors_follow_the_rotation_errors() {
        assert_eq!(
            ProgramError::from(PotError::NewResultKeyNotSigner),
            ProgramError::Custom(27)
        );
        assert_eq!(
            ProgramError::from(PotError::NewResultKeyMismatch),
            ProgramError::Custom(28)
        );
    }

    #[test]
    fn all_lists_every_code_once_in_order() {
        for (index, error) in PotError::ALL.iter().enumerate() {
            assert_eq!(*error as usize, index);
        }
        assert_eq!(PotError::ALL.len(), 29);
        assert_eq!(PotError::ALL[28].name(), "NewResultKeyMismatch");
        assert_eq!(PotError::WrongProgramId.name(), "WrongProgramId");
    }

    #[test]
    fn every_rotation_rejection_has_its_own_code() {
        assert_eq!(
            PotError::from(RotateRejection::NullKey),
            PotError::NullResultKey
        );
        assert_eq!(
            PotError::from(RotateRejection::ColdKey),
            PotError::ResultKeyIsColdKey
        );
        assert_eq!(
            PotError::from(RotateRejection::Unchanged),
            PotError::UnchangedResultKey
        );
    }

    #[test]
    fn every_rejection_has_its_own_code() {
        assert_eq!(
            PotError::from(PayRejection::DayAlreadyPaid),
            PotError::DayAlreadyPaid
        );
        assert_eq!(
            PotError::from(PayRejection::DayOutOfRange),
            PotError::DayOutOfRange
        );
        assert_eq!(PotError::from(PayRejection::TooEarly), PotError::TooEarly);
        assert_eq!(PotError::from(PayRejection::TooLate), PotError::TooLate);
    }
}
