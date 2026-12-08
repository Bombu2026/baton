import { endSummary, gameForDay, games, getGame, getHostedGame, hostedGameForDay, registry, registryForDay } from '@baton/games';
import { NETWORK } from '../config';
import { siteAppSalt } from './app-salt';
import { createCatalog } from './catalog';
import { createIdentity } from './identity';
import { createLeaderboard } from './leaderboard';
import {
  createLocalLinkStore,
  createLocalReplayStore,
  createMemoryStorage,
  DEFAULT_LIMITS,
  PRACTICE_STORAGE_KEY,
  type KeyValueStorage,
} from './local-store';
import { createPot } from './pot';
import { OFF_PUBLISHER, publishingLinks, publishingRuns, remoteServices, type RemoteDeps } from './remote';
import { createSession } from './session';
import type { Services } from './types';
import { createVerifier } from './verifier';

export { browserRemote, type RemoteDeps } from './remote';

export type * from './types';
export { acceptsDailyRun, DAILY_CUTOFF_UTC, dailyCutoffMs, dailyOpen } from './cutoff';
export { PRACTICE_PLAYER, TEST_MODE_PLAYER } from './practice';

// Some private modes and sandboxed frames throw on localStorage: runs then last for the tab only.
function browserStorage(): KeyValueStorage {
  try {
    return window.localStorage;
  } catch {
    return createMemoryStorage();
  }
}

export interface ServicesOptions {
  readonly storage?: KeyValueStorage;
  readonly now?: () => number;
  /** Web Crypto. Without Ed25519, the site runs in simple mode and publishes nothing. */
  readonly subtle?: SubtleCrypto;
  /** Arweave, on a network with a pot (`browserRemote`). Absent or null: no network call anywhere. */
  readonly remote?: RemoteDeps | null;
}

// Seeds and wallet links carry the salt of the network's pot (see app-salt.ts). Daily runs and test
// shifts live under two storage keys and never share a board. Wallet links live under a third key
// and serve both boards. With a remote, daily runs and wallet links also go to Arweave as they are
// filed, and the daily board reads the day from the gateways. Test shifts always stay here.
export function createServices(options: ServicesOptions = {}): Services {
  const storage = options.storage ?? browserStorage();
  const now = options.now ?? Date.now;
  const subtle = options.subtle ?? globalThis.crypto?.subtle;
  const remote = options.remote == null ? null : remoteServices(options.remote, { storage, now, subtle });
  const localRuns = createLocalReplayStore(storage);
  const localLinks = createLocalLinkStore(storage);
  const store = remote === null ? localRuns : publishingRuns(localRuns, remote.publisher);
  const links = remote === null ? localLinks : publishingLinks(localLinks, remote.publisher);
  const practiceStore = createLocalReplayStore(storage, DEFAULT_LIMITS, PRACTICE_STORAGE_KEY);
  const appSalt = siteAppSalt(NETWORK);
  const identity = createIdentity({ storage, links, appSalt, now, subtle });
  const calendar = (day: number): string => gameForDay(day).definition.id;
  const gameTitle = (id: string): string => getGame(id)?.meta.title ?? id;
  const linkCheck = subtle === undefined ? {} : { subtle };
  const readDay = remote === null ? {} : { remote: remote.readDay, published: remote.publisher.published };
  return {
    catalog: createCatalog({ games, gameForDay }),
    // The site draws the start invitation and the result around the frame: it runs the hosted games.
    // A day plays, ranks and verifies on the engine the calendar pins, as the verifier ranks it.
    session: createSession({
      registry,
      registryForDay,
      store,
      practiceStore,
      appSalt,
      gameForDay: calendar,
      getGame: getHostedGame,
      pinnedGame: hostedGameForDay,
      now,
      identity,
      summarize: endSummary,
      localOnly: remote === null,
    }),
    leaderboard: createLeaderboard({ store, practiceStore, links, registry, registryForDay, appSalt, gameForDay: calendar, me: identity.peek, ...linkCheck, ...readDay }),
    verifier: createVerifier({ registry, registryForDay, appSalt, store, gameTitle, gameForDay: calendar }),
    pot: createPot(),
    publisher: remote?.publisher ?? OFF_PUBLISHER,
  };
}
