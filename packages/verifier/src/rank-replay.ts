import { verifyReplay, type GameRegistry, type VerifyResult } from "@baton/engine";
import {
  byAge,
  claimOf,
  compareClaims,
  type Candidate,
  type RankedEntry,
  type RejectReason,
  type RejectedEntry,
  type SkippedEntry,
  type SkipReason,
} from "./rank-types";

export interface ReplayBounds {
  readonly limit: number;
  readonly maxReplaysPerPlayer: number;
  readonly maxReplays: number;
  readonly isPayable: (player: string) => boolean;
}

export interface ReplayPass {
  readonly ranking: readonly RankedEntry[];
  readonly rejected: readonly RejectedEntry[];
  readonly unchecked: readonly string[];
  readonly skipped: readonly SkippedEntry[];
  readonly replays: number;
  /** True when no skipped claim sorts ahead of the best valid run. */
  readonly settled: boolean;
  /** The best valid run of a payable key, once no skipped claim of a payable key sorts ahead of it. */
  readonly payable: RankedEntry | null;
}

type Outcome =
  | { readonly kind: "ranked"; readonly entry: RankedEntry }
  | { readonly kind: "rejected"; readonly reason: RejectReason }
  | { readonly kind: "skipped"; readonly reason: SkipReason }
  | { readonly kind: "unchecked" }
  | { readonly kind: "deferred" };

interface Replayer {
  readonly count: () => number;
  readonly attempts: (player: string) => number;
  /** The verdict, replaying at most once per candidate. Null once the budget is spent. */
  readonly run: (candidate: Candidate) => VerifyResult | null;
}

function createReplayer(registry: GameRegistry, appSalt: Uint8Array, maxReplays: number): Replayer {
  const verdicts = new Map<string, VerifyResult>();
  const perPlayer = new Map<string, number>();
  return {
    count: () => verdicts.size,
    attempts: (player) => perPlayer.get(player) ?? 0,
    run: (candidate) => {
      const known = verdicts.get(candidate.id);
      if (known !== undefined) return known;
      if (verdicts.size >= maxReplays) return null;
      const verdict = verifyReplay(candidate.replay, registry, { appSalt });
      verdicts.set(candidate.id, verdict);
      perPlayer.set(candidate.replay.player, (perPlayer.get(candidate.replay.player) ?? 0) + 1);
      return verdict;
    },
  };
}

// Groups the candidates that share their inputs under at least two keys, oldest first.
function sharedInputs(candidates: readonly Candidate[]): ReadonlyMap<string, readonly Candidate[]> {
  const groups = new Map<string, Candidate[]>();
  for (const c of candidates) groups.set(c.replay.inputs, [...(groups.get(c.replay.inputs) ?? []), c]);
  const shared = new Map<string, readonly Candidate[]>();
  for (const [inputs, group] of groups) {
    if (new Set(group.map((c) => c.replay.player)).size > 1) shared.set(inputs, [...group].sort(byAge));
  }
  return shared;
}

// A valid run whose inputs a valid run of another key already held in an older block is a copy.
// Within one block the depositor picks the id, so the id never decides who owns the inputs.
function olderOwner(candidate: Candidate, group: readonly Candidate[], replayer: Replayer): "none" | "found" | "budget" {
  for (const other of group) {
    if (other.height >= candidate.height) break;
    if (other.replay.player === candidate.replay.player) continue;
    const verdict = replayer.run(other);
    if (verdict === null) return "budget";
    if (verdict.ok) return "found";
  }
  return "none";
}

interface Pass {
  readonly bounds: ReplayBounds;
  readonly replayer: Replayer;
  readonly shared: ReadonlyMap<string, readonly Candidate[]>;
  readonly ranking: readonly RankedEntry[];
  readonly players: ReadonlySet<string>;
}

// Below the floor, only a payable key's run is still worth a replay, and only until one is ranked.
function belowFloor(c: Candidate, pass: Pass): boolean {
  const floor = pass.ranking[pass.bounds.limit - 1];
  if (floor === undefined || c.replay.score >= floor.score) return false;
  const { isPayable } = pass.bounds;
  return !isPayable(c.replay.player) || pass.ranking.some((entry) => isPayable(entry.player));
}

function examine(c: Candidate, first: boolean, pass: Pass): Outcome {
  if (belowFloor(c, pass)) return { kind: "unchecked" };
  if (pass.players.has(c.replay.player)) return { kind: "rejected", reason: "superseded" };
  // Once capped, every later run of the key waits for the second pass, even one already replayed
  // for a copy check: ranking it now would supersede a better run of the key set aside earlier.
  if (first && pass.replayer.attempts(c.replay.player) >= pass.bounds.maxReplaysPerPlayer) return { kind: "deferred" };
  const verdict = pass.replayer.run(c);
  if (verdict === null) return { kind: "skipped", reason: first ? "budget" : "player-cap" };
  if (!verdict.ok) return { kind: "rejected", reason: verdict.reason };
  const owner = olderOwner(c, pass.shared.get(c.replay.inputs) ?? [], pass.replayer);
  if (owner === "budget") return { kind: "skipped", reason: "budget" };
  if (owner === "found") return { kind: "rejected", reason: "copied-inputs" };
  const entry = { id: c.id, height: c.height, player: c.replay.player, score: verdict.score, stateHash: verdict.stateHash };
  return { kind: "ranked", entry };
}

// Replays in claim order, one key at most `maxReplaysPerPlayer` times in the first pass. The runs it
// set aside get their turn in a second pass while the budget lasts. Claims below the limit-th
// validated score are never replayed.
export function replayInOrder(candidates: readonly Candidate[], registry: GameRegistry, appSalt: Uint8Array, bounds: ReplayBounds): ReplayPass {
  const replayer = createReplayer(registry, appSalt, bounds.maxReplays);
  const shared = sharedInputs(candidates);
  let ranking: readonly RankedEntry[] = [];
  const players = new Set<string>();
  const rejected: RejectedEntry[] = [];
  const unchecked: string[] = [];
  const skipped: Candidate[] = [];
  const skipReasons: SkippedEntry[] = [];
  const deferred: Candidate[] = [];
  const visit = (c: Candidate, first: boolean): void => {
    const outcome = examine(c, first, { bounds, replayer, shared, ranking, players });
    if (outcome.kind === "ranked") {
      players.add(outcome.entry.player);
      ranking = [...ranking, outcome.entry].sort(compareClaims);
    } else if (outcome.kind === "rejected") rejected.push({ id: c.id, reason: outcome.reason });
    else if (outcome.kind === "unchecked") unchecked.push(c.id);
    else if (outcome.kind === "deferred") deferred.push(c);
    else {
      skipped.push(c);
      skipReasons.push({ id: c.id, reason: outcome.reason });
    }
  };
  for (const c of candidates) visit(c, true);
  for (const c of deferred) visit(c, false);
  const ahead = (entry: RankedEntry, among: readonly Candidate[]): boolean => among.some((c) => compareClaims(entry, claimOf(c)) > 0);
  const top = ranking[0];
  const settled = top !== undefined && !ahead(top, skipped);
  const best = ranking.find((entry) => bounds.isPayable(entry.player));
  const payableSkipped = skipped.filter((c) => bounds.isPayable(c.replay.player));
  const payable = best !== undefined && !ahead(best, payableSkipped) ? best : null;
  return { ranking, rejected, unchecked, skipped: skipReasons, replays: replayer.count(), settled, payable };
}
