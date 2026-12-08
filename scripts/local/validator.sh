#!/usr/bin/env bash
# Local rehearsal validator: solana-test-validator 4.x on 127.0.0.1 only.
#   scripts/local/validator.sh start | stop | status
# start: new ledger (--reset), devnet feature set (read-only RPC read), Token-2022, ATA and
# MemoSq4 from the hashed dumps of the contract tests, and the final SBPF v3 devnet build of
# baton_pot at BiQHRvzP…, as an upgradeable program whose authority is the deployer.
# Env: BATON_LOCAL_DIR (work dir), BATON_KEYS_DIR (devnet keys), BATON_POT_SO, BATON_POT_SO_SHA256.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WORK=${BATON_LOCAL_DIR:-${TMPDIR:-/tmp}/baton-local}
KEYS=${BATON_KEYS_DIR:-$HOME/.config/solana/baton-devnet}
LEDGER=$WORK/ledger
PIDFILE=$WORK/validator.pid
OUT=$WORK/validator.out
RPC_PORT=8899
FAUCET_PORT=9900
RPC=http://127.0.0.1:$RPC_PORT

SO=${BATON_POT_SO:-$ROOT/programs/baton_pot/target/sbf/devnet/baton_pot.so}
SO_SHA256=${BATON_POT_SO_SHA256:-3ec98bc87c83aaf342e6d940837c4d8aa29f9753354d0a83d0c77d501cd121eb}
FIXTURES=$ROOT/programs/baton_pot/tests-svm/fixtures

PROGRAM_ID=BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo
TOKEN_2022=TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb
ATA=ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL
MEMO=MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr
# Token-2022 v11.1.0: the dump is the programdata, the ELF padded with zeros (launch.md §2).
TOKEN_ELF_BYTES=611056
TOKEN_ELF_SHA256=3dde54d202caa2d10514fd58a154df5f26f07643f9f5fd0402ff08084f0cb954
ATA_SHA256=6804554e69fd3a58caa191dc4a58f4c67223d30ca28ab8987f39fc18d2f7374d
MEMO_SHA256=f520eaf096361abbb9639ea4dc3e5388a87b9330e121f476607b87c46ef67954

SBPF_V3_FEATURE=5cC3foj77CWun58pC51ebHFUWavHWKarWyR5UUik7dnC
SIMD_0500_FEATURE=B8JJXCy5amZyWG9r7EnUYLwzXSXTxG7GZ1qZ1qggo83g
DEVNET_GENESIS=EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG
MAINNET_GENESIS=5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d

fail() { printf 'validator: %s\n' "$*" >&2; exit 1; }
say() { printf 'validator: %s\n' "$*"; }
sha256_of() { shasum -a 256 | cut -d' ' -f1; }
running_pid() { [[ -f $PIDFILE ]] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null && cat "$PIDFILE"; }
rpc_call() { curl -s --max-time 2 -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\"}" "$RPC"; }

# Machine 0xF7 (EM_BPF) at offset 18, flags 0x3 (SBPF v3) at offset 48: launch.md §1.
check_elf() {
  local machine flags
  machine=$(od -An -tu2 -j18 -N2 "$1" | tr -d ' ')
  flags=$(od -An -tu4 -j48 -N4 "$1" | tr -d ' ')
  [[ $machine == 247 && $flags == 3 ]] || fail "$1 is not a final SBPF v3 ELF (machine $machine, flags $flags)"
}

# A dump loads only if its hash matches; a missing dump is cloned from devnet instead.
program_args() {
  local token=$FIXTURES/token-2022.so ata=$FIXTURES/ata.so memo=$FIXTURES/memo.so
  if [[ -f $token ]]; then
    [[ $(head -c "$TOKEN_ELF_BYTES" "$token" | sha256_of) == "$TOKEN_ELF_SHA256" ]] || fail "token-2022.so: ELF hash mismatch"
    [[ $(tail -c +"$((TOKEN_ELF_BYTES + 1))" "$token" | tr -d '\0' | wc -c | tr -d ' ') == 0 ]] || fail "token-2022.so: padding is not zeros"
    printf '%s\n' --upgradeable-program "$TOKEN_2022" "$token" none
  else
    printf '%s\n' --clone-upgradeable-program "$TOKEN_2022"
  fi
  if [[ -f $ata ]]; then
    [[ $(sha256_of <"$ata") == "$ATA_SHA256" ]] || fail "ata.so: hash mismatch"
    printf '%s\n' --bpf-program "$ATA" "$ata"
  else
    printf '%s\n' --clone "$ATA"
  fi
  if [[ -f $memo ]]; then
    [[ $(sha256_of <"$memo") == "$MEMO_SHA256" ]] || fail "memo.so: hash mismatch"
    printf '%s\n' --bpf-program "$MEMO" "$memo"
  else
    printf '%s\n' --clone "$MEMO"
  fi
}

# The devnet feature set. --clone-feature-set fails here: the validator process cannot open an
# outbound connection, while the CLI can. So the CLI reads the feature accounts (read only) and
# every feature not active on devnet is deactivated at genesis, which is what the clone does.
# BATON_CLONE_FEATURE_SET=1 uses the native flag instead.
feature_args() {
  if [[ ${BATON_CLONE_FEATURE_SET:-0} == 1 ]]; then
    printf '%s\n' --clone-feature-set --url devnet
    return
  fi
  solana -u devnet feature status --display-all --output json >"$WORK/devnet-features.json" 2>/dev/null ||
    fail "cannot read the devnet feature set"
  local active
  active=$(jq '[.features[] | select(.status == "active")] | length' "$WORK/devnet-features.json")
  [[ $active -gt 100 ]] || fail "devnet lists only $active active features: refusing a partial read"
  jq -r '.features[] | select(.status != "active") | "--deactivate-feature\n\(.id)"' "$WORK/devnet-features.json"
}

wait_healthy() {
  local i
  for i in $(seq 1 90); do
    [[ $(rpc_call getHealth) == *'"ok"'* ]] && return 0
    running_pid >/dev/null || fail "the validator exited; see $OUT and $LEDGER/validator.log"
    sleep 1
  done
  fail "the RPC did not answer within 90 s"
}

feature_line() {
  solana -u "$RPC" feature status "$1" --output json 2>/dev/null |
    jq -r --arg name "$2" '.features[0] | "\($name) \(.id) \(.status) slot=\(.sinceSlot // "-")"'
}

start() {
  [[ -z $(running_pid || true) ]] || fail "already running (pid $(cat "$PIDFILE")): stop it first"
  ! lsof -nP -iTCP:"$RPC_PORT" -sTCP:LISTEN >/dev/null 2>&1 || fail "port $RPC_PORT is taken"
  solana-test-validator --version | grep -q '^solana-test-validator 4\.' || fail "solana-test-validator 4.x is required"
  [[ -f $SO ]] || fail "missing $SO"
  [[ $(sha256_of <"$SO") == "$SO_SHA256" ]] || fail "$SO: SHA-256 differs from $SO_SHA256"
  check_elf "$SO"
  local deployer program_list feature_list programs=() features=()
  deployer=$(solana-keygen pubkey "$KEYS/deployer.json")
  mkdir -p "$WORK"
  chmod 700 "$WORK"
  program_list=$(program_args)
  feature_list=$(feature_args)
  while IFS= read -r arg; do programs+=("$arg"); done <<<"$program_list"
  while IFS= read -r arg; do features+=("$arg"); done <<<"$feature_list"
  # The ledger lives in the work dir. Devnet is only read, for its feature set.
  nohup solana-test-validator --reset --ledger "$LEDGER" \
    --bind-address 127.0.0.1 --rpc-port "$RPC_PORT" --faucet-port "$FAUCET_PORT" \
    --mint "$deployer" "${features[@]}" \
    "${programs[@]}" \
    --upgradeable-program "$PROGRAM_ID" "$SO" "$deployer" \
    >"$OUT" 2>&1 &
  echo $! >"$PIDFILE"
  wait_healthy
  local genesis
  genesis=$(solana -u "$RPC" genesis-hash)
  [[ $genesis != "$DEVNET_GENESIS" && $genesis != "$MAINNET_GENESIS" ]] || fail "the RPC answers with a public genesis hash"
  say "running pid=$(cat "$PIDFILE") rpc=$RPC genesis=$genesis ledger=$LEDGER"
  say "baton_pot sha256=$SO_SHA256 machine=0xf7 flags=0x3"
  feature_line "$SBPF_V3_FEATURE" "sbpf-v3"
  feature_line "$SIMD_0500_FEATURE" "simd-0500"
  solana -u "$RPC" program show "$PROGRAM_ID" --output json | jq -c '{programId, owner, authority, dataLen}' | sed 's/^/validator: program /'
}

stop() {
  local pid
  pid=$(running_pid || true)
  if [[ -z $pid ]]; then
    say "not running"
    rm -f "$PIDFILE"
    return 0
  fi
  kill "$pid"
  for _ in $(seq 1 30); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  kill -0 "$pid" 2>/dev/null && kill -9 "$pid"
  rm -f "$PIDFILE"
  say "stopped pid=$pid"
}

status() {
  local pid
  pid=$(running_pid || true)
  [[ -n $pid ]] || { say "not running"; return 1; }
  say "running pid=$pid health=$(rpc_call getHealth | jq -r '.result // .error.message')"
}

case ${1:-} in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) fail "usage: $0 start|stop|status" ;;
esac
