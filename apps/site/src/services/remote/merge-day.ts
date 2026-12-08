import type { DepositKind } from '@baton/storage';
import type { StoredLink, StoredReplay } from '@baton/verifier';
import type { RemoteDay } from './day-reader';

/** Whether a run or link of this browser went to Turbo, or is on its way. */
export type Published = (kind: DepositKind, localId: string) => boolean;

const EVERY: Published = () => true;

/**
 * Heights of the deposits of this browser that no gateway lists yet. Past any block height, so a
 * tie on the board goes to the run already in a block, as it will for the verifier.
 */
export const LOCAL_HEIGHT_BASE = 2 ** 40;

export interface MergedDay {
  readonly replays: readonly StoredReplay[];
  readonly links: readonly StoredLink[];
  /** For a run of this browser found on Arweave: its Arweave id, then its id in this browser. */
  readonly localIds: ReadonlyMap<string, string>;
  /** Runs of this browser that no gateway lists and that never left it: the verifier will not see them. */
  readonly unpublished: readonly StoredReplay[];
}

interface Merged<T> {
  readonly entries: readonly T[];
  readonly localIds: ReadonlyMap<string, string>;
  readonly unpublished: readonly T[];
}

interface Deposit {
  readonly id: string;
  readonly height: number;
}

// What Arweave lists stands as listed. A deposit of this browser that a gateway lists is the same run,
// shown under its local id. One that no gateway lists joins only while it is sent or on its way.
function merge<T extends Deposit>(remote: readonly T[], local: readonly T[], textOf: (entry: T) => unknown, counts: (id: string) => boolean): Merged<T> {
  const remoteIds = new Map(remote.map((entry) => [textOf(entry), entry.id]));
  const localIds = new Map<string, string>();
  const pending: T[] = [];
  const unpublished: T[] = [];
  for (const entry of local) {
    const remoteId = remoteIds.get(textOf(entry));
    if (remoteId !== undefined) localIds.set(remoteId, entry.id);
    else if (counts(entry.id)) pending.push({ ...entry, height: LOCAL_HEIGHT_BASE + entry.height });
    else unpublished.push(entry);
  }
  return { entries: [...remote, ...pending], localIds, unpublished };
}

export function mergeDay(
  remote: Pick<RemoteDay, 'replays' | 'links'>,
  local: readonly StoredReplay[],
  localLinks: readonly StoredLink[],
  published: Published = EVERY,
): MergedDay {
  const replays = merge<StoredReplay>(remote.replays, local, (entry) => entry.replay, (id) => published('replay', id));
  const links = merge<StoredLink>(remote.links, localLinks, (entry) => entry.link, (id) => published('link', id));
  return { replays: replays.entries, links: links.entries, localIds: replays.localIds, unpublished: replays.unpublished };
}
