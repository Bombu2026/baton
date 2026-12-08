import { MAX_REPLAY_BYTES, type PubkeyError, type ReplayParseError, type VerifyResult } from '@baton/engine';

type Rejection = Extract<VerifyResult, { ok: false }>;

const KIB = 1024;

const PUBKEY_PROBLEMS: Readonly<Record<PubkeyError, string>> = {
  'invalid-base58': 'it uses characters outside base58',
  'invalid-length': 'it does not decode to 32 bytes',
  'off-curve': 'it is not a point on the ed25519 curve, so no wallet can own it',
  'low-order': 'it is one of the eight weak points of the ed25519 curve, which no wallet can spend from',
};

const SIMULATION_PROBLEMS: Readonly<Record<string, string>> = {
  'invalid-seed': 'the seed is not 32 bytes',
  'ticks-out-of-range': 'the tick count is outside the game limits',
  'too-many-events': 'there are more inputs than the game allows',
  'invalid-event': 'an input has an impossible code or position',
  'ticks-not-monotonic': 'the inputs go back in time',
  'event-gap': 'two inputs are closer together than a human thumb allows',
  'event-after-end': 'an input comes after the end of the game',
  'invalid-score': 'the game produced an impossible score',
};

export function pubkeyMessage(error: PubkeyError): string {
  return `That is not a usable employee ID: ${PUBKEY_PROBLEMS[error]}.`;
}

export function walletMessage(error: PubkeyError): string {
  return `That is not a usable wallet address: ${PUBKEY_PROBLEMS[error]}.`;
}

export const GUEST_AS_WALLET = "That is this browser's guest ID, not a wallet. Paste the address of your own Solana wallet.";

export const UNREGISTERED_NOTE =
  'This browser cannot sign a guest ID, so this run was verified but not filed. Enter your wallet address: your next runs will be filed under it.';

export function parseMessage(error: ReplayParseError): string {
  switch (error.code) {
    case 'too-large':
      return `The run is larger than ${MAX_REPLAY_BYTES / KIB} KiB.`;
    case 'invalid-json':
      return 'That is not valid JSON. Paste the whole run, braces included.';
    case 'not-object':
      return 'A run is a JSON object, not a list or a single value.';
    case 'missing-field':
      return `Missing field "${error.field}".`;
    case 'unknown-field':
      return `Unexpected field "${error.field}". A run has exactly ten fields.`;
    case 'invalid-field':
      return `Field "${error.field}" has a value of the wrong type or out of range.`;
    case 'unsupported-format':
      return 'Unsupported run format. This site reads format 1.';
    case 'non-canonical':
      return 'This run is not in its canonical form. Paste it exactly as the site gave it, on one line.';
  }
}

export function verifyMessage(rejection: Rejection): string {
  const { reason, detail } = rejection;
  switch (reason) {
    case 'unknown-game':
      return `Unknown game "${detail}". This site has no engine for it.`;
    case 'engine-mismatch':
      return `The run names engine ${detail}, which is not the engine this site runs for that game.`;
    case 'tick-rate-mismatch':
      return `The run claims ${detail} ticks per second, which does not match the game.`;
    case 'score-above-max':
      return `The claimed score ${detail} is above the maximum the game allows.`;
    case 'invalid-player':
      return `"player" is not a usable Solana address: ${PUBKEY_PROBLEMS[detail as PubkeyError] ?? detail}.`;
    case 'invalid-inputs':
      return `The recorded inputs cannot be decoded (${detail}).`;
    case 'replay-rejected':
      return `The engine refused the inputs: ${SIMULATION_PROBLEMS[detail] ?? detail}.`;
    case 'ticks-mismatch':
      return `The replay stopped after ${detail} ticks, not after the number the run claims.`;
    case 'incomplete':
      return 'The run stops before the game is over.';
    case 'score-mismatch':
      return `The replay scores ${detail}, not the score the run claims.`;
    case 'state-hash-mismatch':
      return 'The replay ends in a different final state than the run claims.';
  }
}
