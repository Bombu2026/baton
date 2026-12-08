//! The binary under test is a final SBPF v3 ELF, the only kind devnet deploys
//! (SIMD-0500) and the kind the strict parser of solana-sbpf 0.27 expects:
//! EM_BPF, e_flags 3, read-only data at 0, bytecode at 1 << 32.
//! The primitive v3 of platform-tools v1.51 carries EM_SBF (0x107) instead.

use baton_pot_tests_svm::program_so;

const EM_BPF: u16 = 0xF7;
const SBPF_V3_FLAGS: u32 = 3;
const PT_LOAD: u32 = 1;
const PF_X: u32 = 1;
const PF_R: u32 = 4;
const MM_RODATA_START: u64 = 0;
const MM_BYTECODE_START: u64 = 1 << 32;
const E_MACHINE_OFFSET: usize = 18;
const E_FLAGS_OFFSET: usize = 48;
const E_PHOFF_OFFSET: usize = 32;
const E_PHNUM_OFFSET: usize = 56;
const PHDR_LEN: usize = 56;

fn u16_at(bytes: &[u8], offset: usize) -> u16 {
    u16::from_le_bytes(bytes[offset..offset + 2].try_into().expect("2 bytes"))
}

fn u32_at(bytes: &[u8], offset: usize) -> u32 {
    u32::from_le_bytes(bytes[offset..offset + 4].try_into().expect("4 bytes"))
}

fn u64_at(bytes: &[u8], offset: usize) -> u64 {
    u64::from_le_bytes(bytes[offset..offset + 8].try_into().expect("8 bytes"))
}

/// (p_type, p_flags, p_vaddr) of every program header.
fn program_headers(elf: &[u8]) -> Vec<(u32, u32, u64)> {
    let table = usize::try_from(u64_at(elf, E_PHOFF_OFFSET)).expect("usize");
    let count = usize::from(u16_at(elf, E_PHNUM_OFFSET));
    (0..count)
        .map(|index| table + index * PHDR_LEN)
        .map(|header| {
            (
                u32_at(elf, header),
                u32_at(elf, header + 4),
                u64_at(elf, header + 16),
            )
        })
        .collect()
}

fn binary() -> Vec<u8> {
    let path = program_so();
    std::fs::read(&path).unwrap_or_else(|error| panic!("{path} is missing ({error})"))
}

#[test]
fn binary_targets_em_bpf_not_the_primitive_em_sbf() {
    let elf = binary();
    assert_eq!(&elf[..4], b"\x7fELF");
    assert_eq!(u16_at(&elf, E_MACHINE_OFFSET), EM_BPF);
}

#[test]
fn binary_declares_sbpf_v3() {
    assert_eq!(u32_at(&binary(), E_FLAGS_OFFSET), SBPF_V3_FLAGS);
}

/// The strict parser reads the first two program headers only; the linker of
/// platform-tools v1.57 appends a PT_NULL one.
#[test]
fn binary_maps_rodata_at_zero_and_bytecode_at_four_gib() {
    let headers = program_headers(&binary());
    assert!(headers.len() >= 2, "program headers: {headers:?}");
    assert_eq!(
        headers[..2],
        [
            (PT_LOAD, PF_R, MM_RODATA_START),
            (PT_LOAD, PF_X, MM_BYTECODE_START),
        ]
    );
}
