import type { GameRegistry } from "@baton/engine";
import { resolveLinks, type LinkCrypto, type LinkReport, type StoredLink } from "./link";
import { rankDay, rankPractice } from "./rank";
import type { DayRanking, PracticeOptions, RankedEntry, RankOptions } from "./rank-types";
import type { StoredReplay } from "./store";

/** A ranked run with the wallet its guest key is linked to that day, or null for a guest. */
export interface SettledEntry extends RankedEntry {
  readonly wallet: string | null;
}

export interface PayableEntry extends RankedEntry {
  readonly wallet: string;
}

export interface DaySettlement extends Omit<DayRanking, "winner" | "payable" | "ranking"> {
  /** The best valid run, linked or not. Kept for the board: the pot never pays it unless it is `payable`. */
  readonly winner: SettledEntry | null;
  /** What the pot pays: the best valid run whose guest key has a valid link that day, and its wallet. */
  readonly payable: PayableEntry | null;
  readonly ranking: readonly SettledEntry[];
  readonly links: LinkReport;
}

export interface LinkCheck {
  /** Defaults to `globalThis.crypto.subtle`. */
  readonly subtle?: LinkCrypto;
}

type Ranker = (isPayable: (player: string) => boolean) => DayRanking;

async function settle(links: readonly StoredLink[], opts: { readonly day: number; readonly appSalt: Uint8Array } & LinkCheck, rank: Ranker): Promise<DaySettlement> {
  const { wallets, accepted, rejected, ignored } = await resolveLinks(links, opts);
  const ranked = rank((player) => wallets.has(player));
  const withWallet = (entry: RankedEntry): SettledEntry => ({ ...entry, wallet: wallets.get(entry.player) ?? null });
  const wallet = ranked.payable === null ? undefined : wallets.get(ranked.payable.player);
  return {
    ...ranked,
    winner: ranked.winner === null ? null : withWallet(ranked.winner),
    payable: ranked.payable === null || wallet === undefined ? null : { ...ranked.payable, wallet },
    ranking: ranked.ranking.map(withWallet),
    links: { accepted, rejected, ignored },
  };
}

/** Ranks the day by guest key, as `rankDay`, then pays only a guest key linked to a wallet that day. */
export function settleDay(
  entries: readonly StoredReplay[],
  links: readonly StoredLink[],
  registry: GameRegistry,
  opts: RankOptions & LinkCheck,
): Promise<DaySettlement> {
  return settle(links, opts, (isPayable) => rankDay(entries, registry, { ...opts, isPayable }));
}

/** Practice runs with the wallets of the day. Never for the pot. */
export function settlePractice(
  entries: readonly StoredReplay[],
  links: readonly StoredLink[],
  registry: GameRegistry,
  opts: PracticeOptions & LinkCheck,
): Promise<DaySettlement> {
  return settle(links, opts, (isPayable) => rankPractice(entries, registry, { ...opts, isPayable }));
}
