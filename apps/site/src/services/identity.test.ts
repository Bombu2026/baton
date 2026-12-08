import { describe, expect, test } from 'bun:test';
import { APP_SALT_DEV, base58Encode, parsePubkey } from '@baton/engine';
import { getGame, registry } from '@baton/games';
import { passTheBaton } from '@baton/games/pass-the-baton';
import { settleDay } from '@baton/verifier';
import { BATON_MINT } from '../config';
import { fileRun } from './filing';
import { IDENTITY_STORAGE_KEY } from './identity';
import { backupKeyOf, createMemoryStorage, LINKS_STORAGE_KEY, PRACTICE_STORAGE_KEY, REPLAYS_STORAGE_KEY, type KeyValueStorage } from './local-store';
import { PRACTICE_PLAYER } from './practice';
import { createSession } from './session';
import {
  botShift,
  DAY,
  DAY_TEXT,
  driveShift,
  localStack,
  manualClock,
  noEd25519,
  NOON,
  otherGuest,
  perfectTaps,
  player,
  signedBy,
  stubStage,
} from './test-support';
import type { IdentityState, PlayOptions, PlayResult } from './types';

const WALLET = player(900);
const OTHER_WALLET = player(901);
const DAY_MS = 86_400_000;
const NEXT_DAY_TEXT = '2026-12-08';
const at = (hours: number, minutes: number, day = DAY): number => day * DAY_MS + (hours * 60 + minutes) * 60_000;
// The identity point, of order 1: on the curve, but no wallet can spend from it.
const LOW_ORDER = base58Encode(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? 1 : 0)));

interface Browser {
  readonly stack: ReturnType<typeof localStack>;
  readonly session: ReturnType<typeof createSession>;
  play(options?: PlayOptions, style?: 'perfect' | 'idle'): Promise<PlayResult>;
  setNow(ms: number): void;
}

// One browser tab: its storage, its clock, its stage. Shifts run to the end, tapping like the perfect bot or not at all.
function browser(storage: KeyValueStorage = createMemoryStorage(), subtle?: SubtleCrypto): Browser {
  let nowMs = NOON;
  const now = (): number => nowMs;
  const stack = localStack(storage, { now, ...(subtle === undefined ? {} : { subtle }) });
  const clock = manualClock();
  const stage = stubStage();
  const session = createSession({ ...stack.sessionDeps, getGame, now, clock: clock.clock, mountCanvas: stage.mount });
  const keyOf = (state: IdentityState): string => (state.kind === 'simple' ? (state.wallet ?? PRACTICE_PLAYER) : state.guest);
  return {
    stack,
    session,
    async play(options = {}, style = 'perfect') {
      const key = keyOf(await session.identity());
      const day = Math.floor(nowMs / DAY_MS);
      const taps = style === 'perfect' ? perfectTaps(key, day) : new Set<number>();
      return driveShift(() => session.play({} as HTMLElement, 'pass-the-baton', options), clock, stage, taps);
    },
    setNow: (ms) => {
      nowMs = ms;
    },
  };
}

const guestOf = (state: IdentityState): string => {
  if (state.kind === 'simple') throw new Error('expected a guest identity');
  return state.guest;
};

describe('invisible identity', () => {
  test('is created at the first visit, kept across reloads, and is a valid key', async () => {
    const storage = createMemoryStorage();
    const first = browser(storage);

    const state = await first.session.identity();
    const [again, concurrent] = await Promise.all([first.session.identity(), first.session.identity()]);
    const reloaded = await browser(storage).session.identity();

    expect(state).toEqual({ kind: 'guest', guest: guestOf(state), today: null });
    expect(parsePubkey(guestOf(state)).ok).toBe(true);
    expect([guestOf(again), guestOf(concurrent), guestOf(reloaded)]).toEqual([guestOf(state), guestOf(state), guestOf(state)]);
  });

  test('lets a first shift be played without any address, as a guest', async () => {
    const tab = browser();

    const result = await tab.play();
    const guest = guestOf(await tab.session.identity());

    expect(result).toMatchObject({ player: guest, wallet: null, filing: 'filed', score: passTheBaton.definition.maxScore });
    expect(JSON.parse(result.replay).player).toBe(guest);
    const board = await tab.stack.leaderboard.list(DAY_TEXT);
    expect(board.entries).toEqual([
      { rank: 1, player: guest, wallet: null, mine: true, payable: false, score: result.score, status: 'verified', runId: result.runId },
    ]);
  });

  test('makes a shift played without an address payable under the address linked afterwards', async () => {
    const tab = browser();
    const result = await tab.play();

    const outcome = await tab.session.linkWallet(`  ${WALLET} `);

    expect(outcome).toEqual({ wallet: WALLET, scope: 'today', state: { kind: 'linked', guest: result.player, wallet: WALLET, today: WALLET } });
    const board = await tab.stack.leaderboard.list(DAY_TEXT);
    expect(board.entries[0]).toMatchObject({ runId: result.runId, player: result.player, wallet: WALLET, mine: true, payable: true });
    const published = await settleDay(await tab.stack.store.list(DAY), await tab.stack.links.list(DAY), registry, {
      day: DAY,
      appSalt: APP_SALT_DEV,
      gameForDay: tab.stack.gameForDay,
    });
    expect(published.payable).toMatchObject({ player: result.player, wallet: WALLET, score: result.score });
  });

  test('once linked, links the following days without asking again', async () => {
    const tab = browser();
    await tab.session.linkWallet(WALLET);

    tab.setNow(NOON + DAY_MS);
    const state = await tab.session.identity();
    const result = await tab.play();

    expect(state).toMatchObject({ kind: 'linked', wallet: WALLET, today: WALLET });
    expect(result).toMatchObject({ day: NEXT_DAY_TEXT, wallet: WALLET });
    expect((await tab.stack.leaderboard.list(NEXT_DAY_TEXT)).entries[0]).toMatchObject({ wallet: WALLET, payable: true });
  });

  test('changes the address from the next day only: the first link of a day stands', async () => {
    const tab = browser();
    await tab.play();
    await tab.session.linkWallet(WALLET);

    const unlinked = await tab.session.unlinkWallet();
    const relinked = await tab.session.linkWallet(OTHER_WALLET);

    expect(unlinked).toMatchObject({ kind: 'guest', today: WALLET });
    expect(relinked).toMatchObject({ wallet: OTHER_WALLET, scope: 'tomorrow', state: { kind: 'linked', wallet: OTHER_WALLET, today: WALLET } });
    expect((await tab.stack.leaderboard.list(DAY_TEXT)).entries[0]?.wallet).toBe(WALLET);
    tab.setNow(NOON + DAY_MS);
    expect(await tab.session.identity()).toMatchObject({ kind: 'linked', wallet: OTHER_WALLET, today: OTHER_WALLET });
  });

  test('refuses an address no wallet can use, and keeps nothing', async () => {
    const tab = browser();
    const guest = guestOf(await tab.session.identity());

    await expect(tab.session.linkWallet('not a wallet')).rejects.toThrow('one block of letters and digits');
    await expect(tab.session.linkWallet(LOW_ORDER)).rejects.toThrow('weak points');
    await expect(tab.session.linkWallet('Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpumq')).rejects.toThrow('not a usable wallet address');
    await expect(tab.session.linkWallet(BATON_MINT)).rejects.toThrow('$BATON mint');
    await expect(tab.session.linkWallet(guest)).rejects.toThrow("this browser's guest ID");

    expect(await tab.session.identity()).toEqual({ kind: 'guest', guest, today: null });
    expect(await tab.stack.links.list(DAY)).toEqual([]);
  });

  test('waits for the next day when the daily shift is already closed', async () => {
    const tab = browser();
    tab.setNow(at(23, 50));

    const outcome = await tab.session.linkWallet(WALLET);

    expect(outcome).toMatchObject({ scope: 'tomorrow', state: { kind: 'linked', wallet: WALLET, today: null } });
    expect(await tab.stack.links.list(DAY)).toEqual([]);
  });

  test('ignores a link another key forged for this guest', async () => {
    const tab = browser();
    const result = await tab.play();
    const thief = await otherGuest();
    await tab.stack.links.file(await signedBy(thief, result.player, OTHER_WALLET));

    const before = (await tab.stack.leaderboard.list(DAY_TEXT)).entries[0];
    const outcome = await tab.session.linkWallet(WALLET);
    const after = (await tab.stack.leaderboard.list(DAY_TEXT)).entries[0];

    expect(before).toMatchObject({ wallet: null, payable: false });
    expect(outcome.scope).toBe('today');
    expect(after).toMatchObject({ wallet: WALLET, payable: true });
  });

  test('shows the best unlinked run as a guest and makes the next linked run payable', async () => {
    const tab = browser();
    const mine = await tab.play();
    const stranger = await otherGuest();
    const theirs = await fileRun(passTheBaton, DAY, stranger.key, botShift(stranger.key, 'noisy'), tab.stack.filing);
    await tab.stack.links.file(await signedBy(stranger, stranger.key, OTHER_WALLET));

    const board = await tab.stack.leaderboard.list(DAY_TEXT);

    expect(board.entries.map((e) => [e.rank, e.runId, e.wallet, e.mine, e.payable])).toEqual([
      [1, mine.runId, null, true, false],
      [2, theirs.stored?.id ?? '', OTHER_WALLET, false, true],
    ]);
  });

  test('does not count a link signed for another day', async () => {
    const tab = browser();
    const stranger = await otherGuest();
    await fileRun(passTheBaton, DAY, stranger.key, botShift(stranger.key, 'noisy'), tab.stack.filing);
    await tab.stack.links.file(await signedBy(stranger, stranger.key, OTHER_WALLET, DAY - 1));

    const board = await tab.stack.leaderboard.list(DAY_TEXT);

    expect(board.entries[0]).toMatchObject({ player: stranger.key, wallet: null, payable: false });
  });

  test('never writes the private key anywhere but its own record', async () => {
    const storage = createMemoryStorage();
    const tab = browser(storage);
    const result = await tab.play();
    await tab.session.linkWallet(WALLET);
    const secret = (JSON.parse(storage.getItem(IDENTITY_STORAGE_KEY) ?? '{}') as { key?: { d?: string } }).key?.d ?? '';

    expect(secret.length).toBeGreaterThan(40);
    for (const text of [storage.getItem(REPLAYS_STORAGE_KEY), storage.getItem(LINKS_STORAGE_KEY), JSON.stringify(result), JSON.stringify(await tab.session.identity())]) {
      expect(text ?? '').not.toContain(secret);
    }
  });

  test('sets a damaged identity record aside and starts a new one', async () => {
    const storage = createMemoryStorage();
    storage.setItem(IDENTITY_STORAGE_KEY, '{damaged');

    const state = await browser(storage).session.identity();

    expect(state.kind).toBe('guest');
    expect(storage.getItem(backupKeyOf(IDENTITY_STORAGE_KEY))).toBe('{damaged');
  });
});

describe('simple mode, where Web Crypto has no Ed25519', () => {
  test('plays without an address, verifies the run and waits for an address to file', async () => {
    const tab = browser(createMemoryStorage(), noEd25519);

    const state = await tab.session.identity();
    const result = await tab.play();

    expect(state).toEqual({ kind: 'simple', wallet: null });
    expect(result).toMatchObject({ filing: 'unregistered', runId: null, wallet: null, score: passTheBaton.definition.maxScore });
    expect(result.verdict.kind).toBe('valid');
    expect(result.filingNote).toContain('wallet address');
    expect(await tab.stack.store.latest()).toBeNull();
  });

  test('files the next runs under the address once it is given', async () => {
    const tab = browser(createMemoryStorage(), noEd25519);
    await tab.play();

    const outcome = await tab.session.linkWallet(WALLET);
    const result = await tab.play();

    expect(outcome).toEqual({ wallet: WALLET, scope: 'next-runs', state: { kind: 'simple', wallet: WALLET } });
    expect(result).toMatchObject({ player: WALLET, filing: 'filed' });
    expect((await tab.stack.leaderboard.list(DAY_TEXT)).entries).toEqual([
      { rank: 1, player: WALLET, wallet: null, mine: true, payable: false, score: result.score, status: 'verified', runId: result.runId },
    ]);
  });

  test('still refuses an address no wallet can use', async () => {
    const tab = browser(createMemoryStorage(), noEd25519);

    await expect(tab.session.linkWallet(LOW_ORDER)).rejects.toThrow('weak points');
    expect(await tab.session.identity()).toEqual({ kind: 'simple', wallet: null });
  });

  test('keeps test shifts on the practice board', async () => {
    const storage = createMemoryStorage();
    const tab = browser(storage, noEd25519);

    const result = await tab.play({ mode: 'test' });

    expect(result).toMatchObject({ mode: 'test', filing: 'filed', player: PRACTICE_PLAYER });
    expect(storage.getItem(PRACTICE_STORAGE_KEY)).not.toBeNull();
  });
});
