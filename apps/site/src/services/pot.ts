import { BATON_DECIMALS, BATON_MINT, BATON_TOKEN_PROGRAM, PAYOUT_HOUR_UTC } from '../config';
import type { PotInfo, PotSnapshot } from './types';

// No contract yet, so no pot address and no balance to read. Nothing here touches the network.
const SNAPSHOT: PotSnapshot = Object.freeze({
  mint: BATON_MINT,
  decimals: BATON_DECIMALS,
  tokenProgram: BATON_TOKEN_PROGRAM,
  status: Object.freeze({ kind: 'not-deployed' as const }),
  balance: null,
  payoutHourUtc: PAYOUT_HOUR_UTC,
});

export function createPot(): PotInfo {
  return { get: () => Promise.resolve(SNAPSHOT) };
}
