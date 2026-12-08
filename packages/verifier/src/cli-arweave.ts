import { sha256, toHex, utf8 } from "@baton/engine";
import { readDay, type DaySource, type Disagreement, type Fetch, type GatewayReport, type Network } from "@baton/storage";
import { contestedDisagreements, type RunCheck } from "./contested";
import type { LinkReport } from "./link";
import type { RankOptions, RejectedEntry, SkippedEntry } from "./rank-types";
import type { LoadedGames } from "./registry-loader";
import { settleDay, type DaySettlement, type PayableEntry, type SettledEntry } from "./settle";

export { contestedDisagreements, replayCheck, type RunCheck } from "./contested";

export interface ArweaveArgs {
  readonly network: Network;
  /** The union of all of them is ranked. Their order changes nothing: `readDay` reads them by origin. */
  readonly gateways: readonly string[];
}

/** One gateway's listing as printed. `pages` stays out: it follows the page size each gateway picks. */
export type ReportedGateway = Omit<GatewayReport, "pages">;

export interface ArweaveSource extends Pick<DaySource, "complete" | "rejected" | "disagreements"> {
  readonly gateways: readonly ReportedGateway[];
  readonly saturated?: boolean;
  /** The `listed` and `block` disagreements that could change who is paid. One of them is enough for `complete: false`. */
  readonly contested?: readonly Disagreement[];
}

/** What `bun run verify --arweave` prints. Every list is in an order that depends on the items alone. */
export interface ArweaveReport {
  readonly day: number;
  readonly network: Network;
  readonly game: string;
  /** `saturated`: a gateway listed `SATURATION_ITEMS` ids of one kind in the day. Nobody is paid on it. Null otherwise. */
  readonly blocked?: "saturated" | null;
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
  readonly source: ArweaveSource;
  readonly digest: string;
}

/** The digest of a saturated day: SHA-256 of `baton/saturated/v1|network|day`. Anyone recomputes it from the day alone. */
export function saturatedDigest(network: Network, day: number): string {
  return toHex(sha256(utf8(`baton/saturated/v1|${network}|${day}`)));
}

const printed = (g: GatewayReport): ReportedGateway => ({ gateway: g.gateway, kind: g.kind, items: g.items, error: g.error, saturated: g.saturated, malformed: g.malformed });

// The same bytes for anyone who reads the day once it is saturated, whichever gateway saturated and however far it listed.
function saturatedReport(day: number, network: Network, game: string): ArweaveReport {
  return {
    day,
    network,
    game,
    blocked: "saturated",
    winner: null,
    payable: null,
    complete: false,
    ranking: [],
    rejected: [],
    unchecked: [],
    skipped: [],
    replays: 0,
    links: { accepted: [], rejected: [], ignored: [] },
    source: { complete: false, saturated: true, gateways: [], rejected: [], disagreements: [], contested: [] },
    digest: saturatedDigest(network, day),
  };
}

/** `check` replays a run the ranking left aside, when its verdict decides whether a gap between gateways is `contested`. */
export function arweaveReport(source: DaySource, settled: DaySettlement, check: RunCheck): ArweaveReport {
  const { game, winner, payable, complete, ranking, rejected, unchecked, skipped, replays, links, digest } = settled;
  if (source.saturated) return saturatedReport(source.day, source.network, game);
  const contested = contestedDisagreements(source, settled, check);
  return {
    day: source.day,
    network: source.network,
    game,
    blocked: null,
    winner,
    payable,
    complete,
    ranking,
    rejected,
    unchecked,
    skipped,
    replays,
    links,
    source: {
      complete: source.complete && contested.length === 0,
      saturated: false,
      gateways: source.gateways.map(printed),
      rejected: source.rejected,
      disagreements: source.disagreements,
      contested,
    },
    digest,
  };
}

/** 0 for a payable run on a complete day, and for a saturated day: both are verdicts to act on. 1 otherwise. */
export function arweaveExitCode(report: ArweaveReport): 0 | 1 {
  return report.blocked === "saturated" || (report.payable !== null && report.source.complete) ? 0 : 1;
}

/** What the log shows of a saturated day, kept out of the report so that its bytes stay fixed. */
export function saturationNotes(source: DaySource): string {
  return source.gateways
    .filter((g) => g.saturated)
    .map((g) => `saturated: ${g.gateway} ${g.kind} ${g.items} items\n`)
    .join("");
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
