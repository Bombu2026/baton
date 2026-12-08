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
# cargo-build-sbf before it deletes or builds anything.
#
# This binary is the one tests-svm runs on. The deployed binary comes from
# `solana-verify build`: `./check-artifact.sh` proves both are the same bytes.
#
# For each target the script builds twice from clean SBF intermediates and
# requires the same SHA-256, then checks the ELF with the llvm-readelf of the
# same platform-tools: Machine EM_BPF (0xF7), Flags 0x3, first PT_LOAD read-only
# at 0, second PT_LOAD executable at 0x100000000. A primitive v3 (EM_SBF,
# 0x107, platform-tools v1.51) fails the check. The binary lands in
# target/sbf/<target>/baton_pot.so.
# The program keypair cargo-build-sbf writes to target/deploy is never read,
# copied nor removed.

set -euo pipefail
cd "$(dirname "$0")"

readonly CARGO_BUILD_SBF_VERSION="4.5.0"
readonly DEPLOY_SO="target/deploy/baton_pot.so"
readonly SBF_INTERMEDIATES="target/sbpfv3-solana-solana"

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

build_target() {
    local target="$1" feature first second
    case "$target" in
        devnet)  feature="devnet" ;;
        mainnet) feature="mainnet" ;;
        *) echo "unknown target: $target" >&2; return 2 ;;
    esac

    echo "== $target: cargo build-sbf --arch v3 --features $feature ($TOOLS_VERSION), build 1"
    build_once "$feature"
    first="$(sha256 "$DEPLOY_SO")"
    echo "== $target: build 2"
    build_once "$feature"
    second="$(sha256 "$DEPLOY_SO")"
    if [ "$first" != "$second" ]; then
        echo "$target: two builds differ: $first then $second" >&2
        return 1
    fi

    check_elf "$DEPLOY_SO"
    local out="target/sbf/$target/baton_pot.so"
    mkdir -p "$(dirname "$out")"
    cp "$DEPLOY_SO" "$out"
    echo "$target: $(wc -c < "$out" | tr -d ' ') bytes, EM_BPF, SBPF v3, two identical builds"
    shasum -a 256 "$out"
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
    build_target "$target"
done
