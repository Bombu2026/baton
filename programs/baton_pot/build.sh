#!/usr/bin/env bash
# Reproducible final SBPF v3 builds of baton_pot.
#
# Usage: ./build.sh <target>...
#   devnet   feature `devnet`,  final SBPF v3, deployable on devnet
#   mainnet  feature `mainnet`, final SBPF v3, deployable on mainnet; refuses to
#            compile while a mainnet key in `src/constants.rs` is a placeholder
#
# Both clusters get the same toolchain and arch: cargo-build-sbf 4.5.0 (Agave
# 4.4.2) with platform-tools pinned by `[package.metadata.solana]` in
# Cargo.toml, locked dependencies, `--arch v3`. The script refuses any other
# cargo-build-sbf and any unknown target before it deletes or builds anything.
#
# Then it runs `tests/constants_derivation.rs` with the feature of each target
# (POT-01). The compile guard of `src/constants.rs` does not bind the PDAs,
# their bumps nor the pot ATA to the program id: only these tests do. A wrong
# bump would compile and freeze the pot for good. Any failure stops the script
# before it deletes or builds anything.
#
# This binary is the one tests-svm runs on. The deployed binary comes from
# `solana-verify build`: `./check-artifact.sh` proves both are the same bytes.
#
# For each target the script builds twice from clean SBF intermediates and
# requires the same SHA-256, then checks the ELF with the llvm-readelf of the
# same platform-tools: Machine EM_BPF (0xF7), Flags 0x3, first PT_LOAD read-only
# at 0, second PT_LOAD executable at 0x100000000. A primitive v3 (EM_SBF,
# 0x107, platform-tools v1.51) fails the check.
#
# The binary moves to target/sbf/<target>/baton_pot.so: no .so stays in
# target/deploy. A bare `cargo test` in tests-svm loads target/deploy/baton_pot.so
# with the mainnet constants, so a devnet binary left there failed 19 tests.
# Now that run stops on a missing file, and the script prints the right command.
# A .so in target/deploy can only come from `solana-verify build`.
# The program keypair cargo-build-sbf writes to target/deploy is never read,
# copied nor removed.

set -euo pipefail
cd "$(dirname "$0")"

readonly CARGO_BUILD_SBF_VERSION="4.5.0"
readonly DEPLOY_SO="target/deploy/baton_pot.so"
readonly SBF_INTERMEDIATES="target/sbpfv3-solana-solana"
readonly DERIVATION_TEST="constants_derivation"

tools_version() {
    sed -n 's/^tools-version = "\(v[0-9.]*\)"$/\1/p' Cargo.toml
}

readonly TOOLS_VERSION="$(tools_version)"
readonly READELF="$HOME/.cache/solana/$TOOLS_VERSION/platform-tools/llvm/bin/llvm-readelf"

sha256() {
    shasum -a 256 "$1" | cut -d ' ' -f 1
}

# The CLI build prints a PATH warning on stderr: only the version line counts.
check_cargo_build_sbf() {
    local installed
    installed="$(cargo build-sbf --version 2>&1 \
        | sed -n 's/^cargo-build-sbf \([0-9][0-9.]*\)$/\1/p' | head -n 1 || true)"
    if [ "$installed" != "$CARGO_BUILD_SBF_VERSION" ]; then
        echo "expected cargo-build-sbf $CARGO_BUILD_SBF_VERSION (Agave 4.4.2)," \
            "found ${installed:-none}: fix the PATH" >&2
        return 2
    fi
}

# Each target is built with the feature of the same name.
check_target() {
    case "$1" in
        devnet | mainnet) ;;
        *) echo "unknown target: $1 (devnet or mainnet)" >&2; return 2 ;;
    esac
}

check_constants() {
    local feature="$1"
    echo "== $feature: cargo test --features $feature --test $DERIVATION_TEST"
    if ! cargo test --locked --features "$feature" --test "$DERIVATION_TEST"; then
        echo "$feature: $DERIVATION_TEST failed: engrave the values it prints" \
            "in src/constants.rs, nothing was built" >&2
        return 1
    fi
}

build_once() {
    local feature="$1"
    rm -rf "$SBF_INTERMEDIATES"
    rm -f target/deploy/*.so
    cargo build-sbf --arch v3 --features "$feature" -- --locked
    if [ ! -f "$DEPLOY_SO" ]; then
        echo "$feature: $DEPLOY_SO was not produced" >&2
        return 1
    fi
}

# One line for the machine, one for the flags, one per PT_LOAD (flags, vaddr).
elf_summary() {
    "$READELF" -h -l "$1" | awk '
        /^  Machine:/ { print "machine " $2 }
        /^  Flags:/   { print "flags " $2 }
        /^  LOAD /    { print "load " $7 " " $3 }
    '
}

check_elf() {
    local so="$1" expected actual
    expected="machine EM_BPF
flags 0x3
load R 0x0000000000000000
load E 0x0000000100000000"
    actual="$(elf_summary "$so")"
    if [ "$actual" != "$expected" ]; then
        echo "$so is not a final SBPF v3 ELF:" >&2
        echo "$actual" >&2
        return 1
    fi
}

# tests-svm has no `mainnet` feature: its default constants are mainnet's.
tests_svm_command() {
    local target="$1" so="$2" features=""
    if [ "$target" = "devnet" ]; then
        features=" --features devnet"
    fi
    echo "tests-svm: cd tests-svm && BATON_POT_SO=$PWD/$so cargo test --locked$features"
}

build_target() {
    local target="$1" first second
    echo "== $target: cargo build-sbf --arch v3 --features $target ($TOOLS_VERSION), build 1"
    build_once "$target"
    first="$(sha256 "$DEPLOY_SO")"
    echo "== $target: build 2"
    build_once "$target"
    second="$(sha256 "$DEPLOY_SO")"
    if [ "$first" != "$second" ]; then
        echo "$target: two builds differ: $first then $second" >&2
        return 1
    fi

    check_elf "$DEPLOY_SO"
    local out="target/sbf/$target/baton_pot.so"
    mkdir -p "$(dirname "$out")"
    mv "$DEPLOY_SO" "$out"
    echo "$target: $(wc -c < "$out" | tr -d ' ') bytes, EM_BPF, SBPF v3, two identical builds"
    shasum -a 256 "$out"
    tests_svm_command "$target" "$out"
}

if [ -z "$TOOLS_VERSION" ]; then
    echo "Cargo.toml has no [package.metadata.solana] tools-version" >&2
    exit 2
fi
check_cargo_build_sbf
if [ ! -x "$READELF" ]; then
    echo "missing $READELF: run cargo build-sbf once to install platform-tools $TOOLS_VERSION" >&2
    exit 2
fi
if [ "$#" -eq 0 ]; then
    echo "usage: $0 devnet|mainnet ..." >&2
    exit 2
fi
for target in "$@"; do
    check_target "$target"
done
for target in "$@"; do
    check_constants "$target"
done
for target in "$@"; do
    build_target "$target"
done
