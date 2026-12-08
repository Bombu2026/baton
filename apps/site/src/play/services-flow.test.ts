import { describe, expect, test } from 'bun:test';
import type { GameSession, IdentityState, LeaderboardEntry, LinkOutcome } from '../services/types';
import { servicesFlow, walletOf } from './services-flow';

const GUEST = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const WALLET = '9pQrT2aBgAsUtg2CW87d97TXJSDpbD5jBkheTqA83TZR';
const NEXT = 'HkheTqA83TZRuJosgAsU7xKXtg2CW87d97TXJSDpbD5j';

function fakeSession(start: IdentityState, link: (address: string) => Promise<LinkOutcome>): GameSession {
  return {
    localOnly: true,
    identity: () => Promise.resolve(start),
    linkWallet: link,
    unlinkWallet: () => Promise.resolve({ kind: 'guest', guest: GUEST, today: null }),
    play: () => Promise.reject(new Error('not played in this test')),
  };
}

const row = (wallet: string | null, mine: boolean, player = GUEST): LeaderboardEntry => ({
  rank: 1,
  player,
  wallet,
  mine,
  payable: wallet !== null,
  score: 10,
  status: 'verified',
  runId: 'run',
});

describe('walletOf', () => {
  test("reads the wallet today's runs count for", () => {
    expect(walletOf(null)).toBeNull();
    expect(walletOf({ kind: 'guest', guest: GUEST, today: null })).toBeNull();
    expect(walletOf({ kind: 'guest', guest: GUEST, today: WALLET })).toBe(WALLET);
    expect(walletOf({ kind: 'linked', guest: GUEST, wallet: NEXT, today: WALLET })).toBe(WALLET);
    expect(walletOf({ kind: 'linked', guest: GUEST, wallet: NEXT, today: null })).toBe(NEXT);
    expect(walletOf({ kind: 'simple', wallet: WALLET })).toBe(WALLET);
  });
});

describe('servicesFlow', () => {
  test('is a guest that can save until the identity says otherwise', async () => {
    const flow = servicesFlow(fakeSession({ kind: 'simple', wallet: null }, () => Promise.reject(new Error('unused'))));

    expect(flow.canSave()).toBe(true);
    await flow.ready();
    expect(flow.canSave()).toBe(false);
  });

  test('keeps the outcome of a link and its scope', async () => {
    const state: IdentityState = { kind: 'linked', guest: GUEST, wallet: WALLET, today: WALLET };
    const flow = servicesFlow(fakeSession({ kind: 'guest', guest: GUEST, today: null }, (address) => Promise.resolve({ wallet: address, scope: 'today', state })));

    await flow.ready();
    const result = await flow.link(WALLET);

    expect(result).toEqual({ ok: true, wallet: WALLET, scope: 'today' });
    expect(flow.wallet()).toBe(WALLET);
  });

  test("hands back the service's words when an address is refused", async () => {
    const flow = servicesFlow(fakeSession({ kind: 'guest', guest: GUEST, today: null }, () => Promise.reject(new Error('That is the $BATON mint.'))));

    expect(await flow.link('mint')).toEqual({ ok: false, message: 'That is the $BATON mint.' });
  });

  test('shows a guest row as a guest, and the address in simple mode', async () => {
    const guestFlow = servicesFlow(fakeSession({ kind: 'guest', guest: GUEST, today: null }, () => Promise.reject(new Error('unused'))));
    const simpleFlow = servicesFlow(fakeSession({ kind: 'simple', wallet: WALLET }, () => Promise.reject(new Error('unused'))));
    await Promise.all([guestFlow.ready(), simpleFlow.ready()]);

    expect(guestFlow.shownWallet(row(null, true))).toBeNull();
    expect(guestFlow.shownWallet(row(WALLET, false))).toBe(WALLET);
    expect(simpleFlow.shownWallet(row(null, true, WALLET))).toBe(WALLET);
    expect(simpleFlow.shownWallet(row(null, false, NEXT))).toBeNull();
  });
});
