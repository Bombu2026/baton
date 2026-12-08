#!/usr/bin/env bash
# Proves that the binary about to be deployed is a binary the tests ran on.
#
# Usage: ./check-artifact.sh devnet|mainnet <artifact.so> [reference.so]
#   artifact   the ELF `solana-verify build` leaves in target/deploy/baton_pot.so,
#              the one `solana program write-buffer` sends
#   reference  default target/sbf/<cluster>/baton_pot.so, from `./build.sh`
#
# The script stops unless both files are identical byte for byte, then runs the
# whole tests-svm suite on the artifact itself. It compares whole files with
# cmp: `solana-verify get-executable-hash` drops trailing zeros, shasum does not.
# tests-svm has no `mainnet` feature: its default constants are mainnet's.
#
# Order: `./build.sh <cluster>` first, since it deletes target/deploy/*.so and
# leaves none there. Then `solana-verify build`, then this script, then
# write-buffer. Exit 1 on any difference or failed test: the deployment stops
# there.

set -euo pipefail

usage() {
    echo "usage: $0 devnet|mainnet <artifact.so> [reference.so]" >&2
    exit 2
}

require_file() {
    if [ ! -f "$1" ]; then
        echo "missing $2: $1" >&2
        exit 2
    fi
}

absolute() {
    printf '%s/%s\n' "$(cd "$(dirname "$1")" && pwd)" "$(basename "$1")"
}

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
    usage
fi
readonly CLUSTER="$1"
case "$CLUSTER" in
    devnet | mainnet) ;;
    *) echo "unknown cluster: $CLUSTER" >&2; usage ;;
esac

require_file "$2" "artifact (run solana-verify build after ./build.sh $CLUSTER)"
artifact="$(absolute "$2")"
readonly ARTIFACT="$artifact"
if [ "$#" -eq 3 ]; then
    require_file "$3" "reference"
    reference="$(absolute "$3")"
fi

cd "$(dirname "$0")"
if [ "$#" -eq 2 ]; then
    require_file "target/sbf/$CLUSTER/baton_pot.so" "reference (run ./build.sh $CLUSTER)"
    reference="$(absolute "target/sbf/$CLUSTER/baton_pot.so")"
fi
readonly REFERENCE="$reference"

if ! cmp -s "$ARTIFACT" "$REFERENCE"; then
    echo "$CLUSTER: $ARTIFACT differs from the tested $REFERENCE" >&2
    shasum -a 256 "$ARTIFACT" "$REFERENCE" >&2
    exit 1
fi

echo "== $CLUSTER: identical to $REFERENCE, tests-svm on $ARTIFACT"
cd tests-svm
if [ "$CLUSTER" = "devnet" ]; then
    BATON_POT_SO="$ARTIFACT" cargo test --locked --features devnet
else
    BATON_POT_SO="$ARTIFACT" cargo test --locked
fi
echo "$CLUSTER: deployable, tested and identical to $REFERENCE"
shasum -a 256 "$ARTIFACT"
