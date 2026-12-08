import { describe, expect, test } from 'bun:test';
import { NETWORKS } from '../networks';
import { fetchPotBalance, potQuery } from './balance';

// Read-only call to the public devnet RPC. Off by default so `bun test` stays offline:
// BATON_LIVE_RPC=1 bun test apps/site/src/pot/balance.live.test.ts
const LIVE = process.env['BATON_LIVE_RPC'] === '1';
const LIVE_TIMEOUT_MS = 20_000;

describe.skipIf(!LIVE)('devnet RPC, live and read-only', () => {
  test(
    'answers the pot query with a balance the parser accepts',
    async () => {
      const query = potQuery(NETWORKS.devnet);
      expect(query).not.toBeNull();
      if (query === null) return;

      const amount = await fetchPotBalance(query, (url, init) => fetch(url, init));

      expect(amount.decimals).toBe(6);
      expect(amount.raw >= 0n).toBe(true);
    },
    LIVE_TIMEOUT_MS,
  );
});
