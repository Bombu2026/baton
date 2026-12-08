import { readDay, type DaySource, type Fetch, type Network } from "@baton/storage";
import type { LinkReport } from "./link";
import type { RankOptions, RejectedEntry, SkippedEntry } from "./rank-types";
import type { LoadedGames } from "./registry-loader";
import { settleDay, type DaySettlement, type PayableEntry, type SettledEntry } from "./settle";

export interface ArweaveArgs {
  readonly network: Network;
  /** Listed in this order; the union of all of them is ranked. */
  readonly gateways: readonly string[];
}

/** What `bun run verify --arweave` prints. Every list is in an order that depends on the items alone. */
export interface ArweaveReport {
  readonly day: number;
  readonly network: Network;
  readonly game: string;
  readonly winner: SettledEntry | null;
  readonly payable: PayableEntry | null;
  readonly complete: boolean;
  readonly ranking: readonly SettledEntry[];
  readonly rejected: readonly RejectedEntry[];
  readonly unchecked: readonly string[];
  readonly skipped: readonly SkippedEntry[];
  readonly replays: number;
  readonly links: LinkReport;
  /** What the gateways listed and why items never reached the ranking. `complete: false`: do not pay. */
  readonly source: Pick<DaySource, "complete" | "gateways" | "rejected" | "disagreements">;
  readonly digest: string;
}

export function arweaveReport(source: DaySource, settled: DaySettlement): ArweaveReport {
  const { game, winner, payable, complete, ranking, rejected, unchecked, skipped, replays, links, digest } = settled;
  const { gateways, disagreements } = source;
  return {
    day: source.day,
    network: source.network,
    game,
    winner,
    payable,
    complete,
    ranking,
    rejected,
    unchecked,
    skipped,
    replays,
    links,
    source: { complete: source.complete, gateways, rejected: source.rejected, disagreements },
    digest,
  };
}

/** Reads the day from the gateways, then settles it as `--links` does: by guest key, paying a linked one. */
export async function settleFromArweave(
  arweave: ArweaveArgs,
  rank: RankOptions,
  games: LoadedGames,
  fetch: Fetch,
): Promise<{ readonly source: DaySource; readonly settled: DaySettlement }> {
  const source = await readDay({ day: rank.day, network: arweave.network, gateways: arweave.gateways, fetch });
  const settled = await settleDay(source.replays, source.links, games.registry, rank);
  return { source, settled };
}
