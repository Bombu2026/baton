import { parseReplay, serializeLink, serializeReplay, type Replay } from '@baton/engine';
import { ed25519Ready, type Fetch, type Network } from '@baton/storage';
import type { StoredReplay } from '@baton/verifier';
import type { NetworkConfig } from '../../networks';
import { acceptsDailyRun } from '../cutoff';
import type { FileReceipt, KeyValueStorage, LocalLinkStore, LocalReplayStore } from '../local-store';
import { dayReader, type ReadRemoteDay } from './day-reader';
import type { BuildDeposit } from './deposit-build';
import { createPublisher, type DepositPublisher } from './publisher';
import { keepaliveSender } from './turbo-send';
import { workerBuild } from './worker-build';

export type { ReadRemoteDay } from './day-reader';
export { OFF_PUBLISHER, type DepositPublisher } from './publisher';

/** What a network with a pot needs to reach Arweave. Tests pass a fake fetch and build in-thread. */
export interface RemoteDeps {
  readonly network: Network;
  readonly fetch: Fetch;
  readonly build: BuildDeposit;
  /** Defaults to `DEFAULT_GATEWAYS`. */
  readonly gateways?: readonly string[];
  /** Defaults to `TURBO_UPLOAD_URL`. */
  readonly uploadUrl?: string;
  /** Tests only: the verifier asks for POW_BITS. */
  readonly powBits?: number;
}

export interface RemoteServices {
  readonly publisher: DepositPublisher;
  readonly readDay: ReadRemoteDay;
}

export interface RemoteContext {
  readonly storage: KeyValueStorage;
  readonly now: () => number;
  readonly subtle: SubtleCrypto | undefined;
}

/** How the page is served: by the dev server or not, and the VITE_BATON_PUBLISH it was given. */
export interface PageMode {
  readonly dev: boolean;
  readonly publish: string | undefined;
}

/** The value of VITE_BATON_PUBLISH that lets a dev server publish. */
export const PUBLISH_FLAG = '1';

/**
 * The page's wiring. Null while the network has no pot address, and on a dev server unless
 * VITE_BATON_PUBLISH is 1: then nothing leaves the browser. Deposits on Arweave are permanent.
 */
export function browserRemote(network: NetworkConfig, mode: PageMode): RemoteDeps | null {
  if (network.potAddress === null) return null;
  if (mode.dev && mode.publish !== PUBLISH_FLAG) return null;
  return { network: network.name, fetch: (url, init) => window.fetch(url, init), build: workerBuild };
}

export function remoteServices(deps: RemoteDeps, context: RemoteContext): RemoteServices {
  const optional = {
    ...(deps.gateways === undefined ? {} : { gateways: deps.gateways }),
    ...(deps.powBits === undefined ? {} : { powBits: deps.powBits }),
  };
  const publisher = createPublisher({
    network: deps.network,
    storage: context.storage,
    build: deps.build,
    send: keepaliveSender(deps.fetch, deps.uploadUrl),
    canSign: () => ed25519Ready(context.subtle),
    isOpen: (day) => acceptsDailyRun(day, context.now()),
    ...(deps.powBits === undefined ? {} : { powBits: deps.powBits }),
  });
  publisher.resume();
  return { publisher, readDay: dayReader({ network: deps.network, fetch: deps.fetch, now: context.now, ...optional }) };
}

// Whether `stored` is a run of the same key that scores at least as much. Once published, it ranks
// first for the verifier, since a tie goes to the earlier run.
function outscores(stored: StoredReplay, replay: Replay): boolean {
  const parsed = parseReplay(stored.replay);
  return parsed.ok && parsed.value.player === replay.player && parsed.value.score >= replay.score;
}

/**
 * Daily runs go to Arweave as they are filed, when they can still win: a run no better than the best
 * run its key published that day stays here, and leaves the day's deposits to runs that count.
 * The local copy stays whatever happens to the upload.
 */
export function publishingRuns(store: LocalReplayStore, publisher: DepositPublisher): LocalReplayStore {
  const beaten = async (replay: Replay, id: string): Promise<boolean> => {
    const sameDay = await store.list(replay.day);
    return sameDay.some((stored) => stored.id !== id && publisher.published('replay', stored.id) && outscores(stored, replay));
  };
  const file = async (replay: Replay): Promise<FileReceipt> => {
    const receipt = await store.file(replay);
    if (!(await beaten(replay, receipt.stored.id))) publisher.publish('replay', receipt.stored.id, replay.day, serializeReplay(replay));
    return receipt;
  };
  return { ...store, file, publish: async (replay) => (await file(replay)).stored };
}

/** Wallet links go to Arweave as they are signed, the automatic link of each new day included. */
export function publishingLinks(links: LocalLinkStore, publisher: DepositPublisher): LocalLinkStore {
  return {
    ...links,
    async file(link) {
      const receipt = await links.file(link);
      publisher.publish('link', receipt.stored.id, link.day, serializeLink(link));
      return receipt;
    },
  };
}
