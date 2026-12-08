#!/usr/bin/env bash
# Prepares the local validator as devnet will be, after scripts/local/validator.sh start:
# SOL by local airdrop, the test mint at its devnet address with the metadata of the real mint
# (launch.md §7.4, -u localhost), its authorities revoked, a byte comparison with the dump of the
# real mint, State by scripts/chain/init.ts, a little SOL for Pot, then a donation sent the way a
# wallet sends it: CreateIdempotent of the pot ATA, then TransferChecked.
#   scripts/local/setup.sh WINNER_ADDRESS [DONATION_TOKENS]
# Every command names the local RPC and a config file of the work dir: the default Solana
# config of this machine points at devnet and is never read.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WORK=${BATON_LOCAL_DIR:-${TMPDIR:-/tmp}/baton-local}
KEYS=${BATON_KEYS_DIR:-$HOME/.config/solana/baton-devnet}
RPC=http://127.0.0.1:8899
CFG=$WORK/cli-config.yml
ABI=$ROOT/programs/baton_pot/abi.json
REAL_MINT_DUMP=$ROOT/programs/baton_pot/tests-svm/fixtures/baton-mint.json
URI=https://m.rapidlaunch.io/m/LRzt7gxgX
DEVNET_GENESIS=EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG
MAINNET_GENESIS=5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d

WINNER=${1:?usage: setup.sh WINNER_ADDRESS [DONATION_TOKENS]}
DONATION=${2:-1000}

fail() { printf 'setup: %s\n' "$*" >&2; exit 1; }
say() { printf 'setup: %s\n' "$*"; }
abi() { jq -r "$1" "$ABI"; }
sol() { solana -C "$CFG" -u "$RPC" "$@"; }
spl() { spl-token -C "$CFG" -u "$RPC" "$@"; }
signature_of() { grep -Eo '[1-9A-HJ-NP-Za-km-z]{86,88}' | tail -1; }

mkdir -p "$WORK"
printf 'json_rpc_url: "%s"\nwebsocket_url: ""\nkeypair_path: "%s"\ncommitment: confirmed\n' "$RPC" "$KEYS/deployer.json" >"$CFG"
genesis=$(sol genesis-hash)
[[ $genesis != "$DEVNET_GENESIS" && $genesis != "$MAINNET_GENESIS" ]] || fail "the RPC is a public cluster"

MINT=$(abi .clusters.devnet.mint)
POT=$(abi .clusters.devnet.pot.address)
POT_ATA=$(abi .clusters.devnet.potTokenAccount)
DEPLOYER=$(solana-keygen pubkey "$KEYS/deployer.json")
RESULT=$(solana-keygen pubkey "$KEYS/result.json")
[[ $RESULT == "$(abi .clusters.devnet.initialResultKey)" ]] || fail "result.json is not the devnet result key of abi.json"
[[ $(solana-keygen pubkey "$KEYS/mint.json") == "$MINT" ]] || fail "mint.json is not the devnet mint of abi.json"
[[ $(solana-keygen pubkey "$KEYS/cold.json") == "$(abi .clusters.devnet.coldKey)" ]] || fail "cold.json is not the devnet cold key of abi.json"
PAYER=(--fee-payer "$KEYS/deployer.json")

say "airdrops: deployer 100, result 10, winner 1 SOL"
sol airdrop 100 "$DEPLOYER" >/dev/null
sol airdrop 10 "$RESULT" >/dev/null
sol airdrop 1 "$WINNER" >/dev/null

say "mint $MINT: Token-2022, 6 decimals, MetadataPointer to itself"
spl create-token --program-2022 --decimals 6 --enable-metadata --mint-authority "$DEPLOYER" "${PAYER[@]}" "$KEYS/mint.json" >/dev/null
spl initialize-metadata "$MINT" baton baton "$URI" --program-2022 --mint-authority "$KEYS/deployer.json" --update-authority "$DEPLOYER" "${PAYER[@]}" >/dev/null
spl create-account "$MINT" --owner "$DEPLOYER" "${PAYER[@]}" >/dev/null
spl mint "$MINT" 1000000000 --mint-authority "$KEYS/deployer.json" "${PAYER[@]}" >/dev/null
for authority in metadata metadata-pointer mint; do
  spl authorize "$MINT" "$authority" --disable --authority "$KEYS/deployer.json" "${PAYER[@]}" >/dev/null
done
sol account "$MINT" --output json --output-file "$WORK/mint-local.json" >/dev/null
spl display "$MINT" --output json >"$WORK/mint-display.json"
say "mint display: $(jq -c '{decimals, supply, mintAuthority: .mintAuthority, freezeAuthority: .freezeAuthority}' "$WORK/mint-display.json")"
bun "$ROOT/scripts/local/mint-check.ts" --real "$REAL_MINT_DUMP" --copy "$WORK/mint-local.json" >"$WORK/mint-check.json" ||
  fail "the test mint differs from the real one: $(jq -c '{diffs, problems}' "$WORK/mint-check.json")"
say "mint check: $(jq -c '{equal, size, masked: [.masked[].field], diffs}' "$WORK/mint-check.json")"

bun "$ROOT/scripts/chain/init.ts" --cluster local --payer "$KEYS/deployer.json" --rpc "$RPC" >"$WORK/init.json" ||
  fail "init: $(cat "$WORK/init.json")"
say "init: $(jq -c '{status, signature}' "$WORK/init.json")"

say "Pot $POT: 0.01 SOL, then a donation of $DONATION tokens to $POT_ATA"
sol transfer "$POT" 0.01 --allow-unfunded-recipient --from "$KEYS/deployer.json" "${PAYER[@]}" >/dev/null
donation=$(spl transfer "$MINT" "$DONATION" "$POT" --fund-recipient --owner "$KEYS/deployer.json" "${PAYER[@]}" 2>&1) ||
  fail "donation refused: $donation"
say "donation signature: $(signature_of <<<"$donation")"
say "pot balance: $(spl balance --address "$POT_ATA")"
