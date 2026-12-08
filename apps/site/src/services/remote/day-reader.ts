import { dayFromUnixSeconds } from '@baton/engine';
import { readDay, type DaySource, type Fetch, type GatewayReport, type Network, type ReadDayOptions, type SourcedLink, type SourcedReplay } from '@baton/storage';
import { liveFetch } from './live-fetch';

/** The runs and links of a day as the gateways list them, every item checked by `readDay`. */
export interface RemoteDay {
  readonly replays: readonly SourcedReplay[];
  readonly links: readonly SourcedLink[];
  /** A gateway listed more deposits than it can read: no run is read, and nobody is paid for the day. */
  readonly saturated: boolean;
  /** False when a gateway did not list the whole day or an item could not be read: runs may be missing. */
  readonly complete: boolean;
  /** What each gateway listed, with its error when it failed. */
  readonly gateways: readonly GatewayReport[];
}

export type ReadRemoteDay = (day: number) => Promise<RemoteDay>;

export interface DayReaderDeps {
  readonly network: Network;
  readonly fetch: Fetch;
  readonly now: () => number;
  /** Defaults to `DEFAULT_GATEWAYS`. */
  readonly gateways?: readonly string[];
  /** Tests only: the verifier asks for POW_BITS. */
  readonly powBits?: number;
}

/** Today moves: read again after a minute. An older day barely moves once its blocks are in. */
export const TODAY_TTL_MS = 60_000;
export const PAST_TTL_MS = 10 * 60_000;
export const UNREACHABLE = 'Arweave did not answer.';

const CACHED_DAYS = 4;
const MS_PER_SECOND = 1000;

/** The day as the board takes it. Throws when no gateway answered: then the board falls back. */
export function remoteDayOf(source: DaySource): RemoteDay {
  if (source.gateways.every((report) => report.error !== null)) throw new Error(UNREACHABLE);
  const { replays, links, saturated, complete, gateways } = source;
  return { replays, links, saturated, complete, gateways };
}

// One read per day per minute, shared by every caller: the board, its refresh and yesterday's winner.
// A failed read is kept as long as a good one, so a gateway that is down is not asked again at once.
export function dayReader(deps: DayReaderDeps): ReadRemoteDay {
  const gatewayFetch = liveFetch(deps.fetch);
  const cache = new Map<number, { readonly at: number; readonly day: Promise<RemoteDay> }>();
  return (day) => {
    const now = deps.now();
    const today = dayFromUnixSeconds(now / MS_PER_SECOND);
    const hit = cache.get(day);
    if (hit !== undefined && now - hit.at < (day === today ? TODAY_TTL_MS : PAST_TTL_MS)) return hit.day;
    const options: ReadDayOptions = {
      day,
      network: deps.network,
      fetch: gatewayFetch(day),
      ...(deps.gateways === undefined ? {} : { gateways: deps.gateways }),
      ...(deps.powBits === undefined ? {} : { powBits: deps.powBits }),
    };
    const read = readDay(options).then(remoteDayOf);
    cache.delete(day);
    cache.set(day, { at: now, day: read });
    for (const old of [...cache.keys()].slice(0, Math.max(0, cache.size - CACHED_DAYS))) cache.delete(old);
    return read;
  };
}
