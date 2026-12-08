import { APP_SALT_DEV, base58Encode, daySeed, parsePubkey, playerSeed, simulate, type FrameClock, type RunResult } from '@baton/engine';
import { getGame, registry } from '@baton/games';
import { noisyBot, perfectBot, passTheBaton } from '@baton/games/pass-the-baton';
import { signLink, type LinkCrypto } from '@baton/verifier';
import { fakeContext, installCanvasGlobals } from '../../../../packages/art/test/fake-canvas';
import { testPlayer } from '../../../../packages/engine/src/testing/players';
import type { FilingDeps } from './filing';
import { createIdentity, type Identity } from './identity';
import { createLeaderboard } from './leaderboard';
import {
  createLocalLinkStore,
  createLocalReplayStore,
  createMemoryStorage,
  DEFAULT_LIMITS,
  PRACTICE_STORAGE_KEY,
  type KeyValueStorage,
  type LocalLinkStore,
  type LocalReplayStore,
} from './local-store';
import type { GameId, Leaderboard } from './types';

// 2026-12-07 UTC.
export const DAY = 20_794;
export const DAY_TEXT = '2026-12-07';
export const NOON = Date.UTC(2026, 11, 7, 12);

export const player = (index: number): string => testPlayer(index);

export function seedFor(playerKey: string, day = DAY): Uint8Array {
  const key = parsePubkey(playerKey);
  if (!key.ok) throw new Error(`test player ${playerKey} is not a valid key: ${key.error}`);
  return playerSeed(daySeed(day, APP_SALT_DEV), key.value);
}

// What runGame would hand back after the bot played the shift on a real canvas.
export function botShift(playerKey: string, style: 'perfect' | 'noisy', day = DAY): RunResult {
  const seed = seedFor(playerKey, day);
  const bot = style === 'perfect' ? perfectBot(seed) : noisyBot(seed);
  const run = simulate(passTheBaton.definition, seed, bot.events, bot.ticks);
  if (!run.ok) throw new Error(`bot shift did not simulate: ${run.error}`);
  return { events: [...bot.events], ticks: run.value.ticksRun, score: run.value.score, stateHash: run.value.stateHash };
}

export interface LocalStack {
  readonly storage: KeyValueStorage;
  readonly store: LocalReplayStore;
  readonly practiceStore: LocalReplayStore;
  readonly links: LocalLinkStore;
  readonly identity: Identity;
  readonly filing: FilingDeps;
  /** Everything a session needs but the game lookup, the clock and the canvas. */
  readonly sessionDeps: FilingDeps & {
    readonly practiceStore: LocalReplayStore;
    readonly gameForDay: (day: number) => GameId;
    readonly identity: Identity;
  };
  readonly leaderboard: Leaderboard;
  readonly gameTitle: (id: string) => string;
  /** The test calendar: Pass the Baton every day. */
  readonly gameForDay: (day: number) => GameId;
}

export interface StackOptions {
  readonly now?: () => number;
  readonly subtle?: SubtleCrypto;
}

export function localStack(storage: KeyValueStorage = createMemoryStorage(), options: StackOptions = {}): LocalStack {
  const store = createLocalReplayStore(storage);
  const practiceStore = createLocalReplayStore(storage, DEFAULT_LIMITS, PRACTICE_STORAGE_KEY);
  const links = createLocalLinkStore(storage);
  const now = options.now ?? ((): number => NOON);
  const subtle = options.subtle ?? crypto.subtle;
  const identity = createIdentity({ storage, links, appSalt: APP_SALT_DEV, now, subtle });
  const gameForDay = (): GameId => passTheBaton.definition.id;
  const filing = { registry, store, appSalt: APP_SALT_DEV };
  const leaderboard = createLeaderboard({ store, practiceStore, links, registry, appSalt: APP_SALT_DEV, gameForDay, me: identity.peek, subtle });
  const gameTitle = (id: string): string => getGame(id)?.meta.title ?? id;
  return {
    storage,
    store,
    practiceStore,
    links,
    identity,
    filing,
    sessionDeps: { ...filing, practiceStore, gameForDay, identity },
    leaderboard,
    gameTitle,
    gameForDay,
  };
}

/** A guest key held by someone else: another browser, or a thief. */
export interface OtherGuest {
  readonly key: string;
  readonly privateKey: CryptoKey;
}

export async function otherGuest(): Promise<OtherGuest> {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair;
  return { key: base58Encode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), privateKey: pair.privateKey };
}

export function signedBy(signer: OtherGuest, guest: string, wallet: string, day = DAY) {
  return signLink(signer.privateKey, { guest, wallet, day }, { appSalt: APP_SALT_DEV });
}

const notSupported = (): Promise<never> => Promise.reject(new DOMException('Ed25519 is not supported', 'NotSupportedError'));

/** Web Crypto as in browsers without Ed25519: every Ed25519 call fails. */
export const noEd25519 = {
  generateKey: notSupported,
  importKey: notSupported,
  exportKey: notSupported,
  sign: notSupported,
  verify: notSupported,
} as unknown as SubtleCrypto & LinkCrypto;

// A hair over one tick per frame, so float error never turns a frame into zero steps.
const FRAME_MS = 1000 / 60 + 1e-6;

export interface ManualClock {
  readonly clock: FrameClock;
  /** Runs one frame. False once the game stopped asking for frames. */
  frame(): boolean;
  waiting(): boolean;
}

export function manualClock(): ManualClock {
  let time = 0;
  let pending: ((time: number) => void) | null = null;
  return {
    clock: {
      now: () => time,
      request: (callback) => {
        pending = callback;
        return 1;
      },
      cancel: () => {
        pending = null;
      },
    },
    frame: () => {
      const callback = pending;
      if (callback === null) return false;
      pending = null;
      time += FRAME_MS;
      callback(time);
      return true;
    },
    waiting: () => pending !== null,
  };
}

type Listener = (event: unknown) => void;

export interface StubStage {
  readonly mount: () => HTMLCanvasElement;
  tap(): void;
  readonly listeners: Map<string, Listener>;
}

// Stand-in for the canvas: drawing calls go to the art kit's recording context (it answers
// getTransform, gradients and measureText like a real one, with Path2D and OffscreenCanvas
// installed), input listeners are kept so the test can tap.
export function stubStage(): StubStage {
  installCanvasGlobals();
  const listeners = new Map<string, Listener>();
  const on = (prefix: string) => ({
    addEventListener: (type: string, listener: Listener) => listeners.set(`${prefix}${type}`, listener),
    removeEventListener: (type: string) => listeners.delete(`${prefix}${type}`),
  });
  const context = fakeContext().ctx;
  const canvas = {
    width: 0,
    height: 0,
    ownerDocument: on('document:'),
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }),
    ...on(''),
  };
  return {
    mount: () => canvas as unknown as HTMLCanvasElement,
    tap: () => listeners.get('pointerdown')?.({ button: 0, clientX: 180, clientY: 320, preventDefault: () => undefined }),
    listeners,
  };
}

const MAX_START_WAITS = 500;

// `play` awaits the identity and Web Crypto before the first frame: wait for it, or for an early refusal.
export async function untilStarted(pending: Promise<unknown>, waiting: () => boolean): Promise<void> {
  let settled = false;
  pending.then(
    () => (settled = true),
    () => (settled = true),
  );
  for (let i = 0; i < MAX_START_WAITS && !waiting() && !settled; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Starts a shift, then plays it frame by frame, tapping on the given ticks. */
export async function driveShift<T>(start: () => Promise<T>, clock: ManualClock, stage: StubStage, taps: ReadonlySet<number> = new Set()): Promise<T> {
  const pending = start();
  await untilStarted(pending, clock.waiting);
  for (let tick = 0; ; tick++) {
    if (taps.has(tick)) stage.tap();
    if (!clock.frame()) break;
  }
  return pending;
}

/** The ticks the perfect bot taps on, for a shift under `key`. */
export const perfectTaps = (key: string, day = DAY): ReadonlySet<number> => new Set(perfectBot(seedFor(key, day)).events.map((event) => event.tick));
