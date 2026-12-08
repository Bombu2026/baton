import { endSummary, gameForDay, games, getGame, getHostedGame, registry } from '@baton/games';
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
import { createSession } from './session';
import type { Services } from './types';
import { createVerifier } from './verifier';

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

// Everything stays in this browser until publishing opens: no network call anywhere.
// Seeds and wallet links carry the salt of the network's pot (see app-salt.ts).
// Daily runs and test shifts live under two storage keys and never share a board. Wallet links
// live under a third key and serve both boards. Without Ed25519 in `subtle`, the site runs in simple mode.
export function createServices(
  storage: KeyValueStorage = browserStorage(),
  now: () => number = Date.now,
  subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle,
): Services {
  const store = createLocalReplayStore(storage);
  const practiceStore = createLocalReplayStore(storage, DEFAULT_LIMITS, PRACTICE_STORAGE_KEY);
  const links = createLocalLinkStore(storage);
  const appSalt = siteAppSalt(NETWORK);
  const identity = createIdentity({ storage, links, appSalt, now, subtle });
  const calendar = (day: number): string => gameForDay(day).definition.id;
  const gameTitle = (id: string): string => getGame(id)?.meta.title ?? id;
  const linkCheck = subtle === undefined ? {} : { subtle };
  return {
    catalog: createCatalog({ games, gameForDay }),
    // The site draws the start invitation and the result around the frame: it runs the hosted games.
    session: createSession({ registry, store, practiceStore, appSalt, gameForDay: calendar, getGame: getHostedGame, now, identity, summarize: endSummary }),
    leaderboard: createLeaderboard({ store, practiceStore, links, registry, appSalt, gameForDay: calendar, me: identity.peek, ...linkCheck }),
    verifier: createVerifier({ registry, appSalt, store, gameTitle, gameForDay: calendar }),
    pot: createPot(),
  };
}
