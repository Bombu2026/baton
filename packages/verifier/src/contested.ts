import { parseLink, parseReplay, verifyReplay, type GameRegistry, type Replay } from "@baton/engine";
import type { DaySource, Disagreement } from "@baton/storage";
import { compareClaims } from "./rank-types";
import type { DaySettlement } from "./settle";

/** True when the run replays valid. Asked only of a run the ranking never replayed and whose verdict decides. */
export type RunCheck = (replay: Replay) => boolean;

export const replayCheck =
  (registry: GameRegistry, appSalt: Uint8Array): RunCheck =>
  (replay) =>
    verifyReplay(replay, registry, { appSalt }).ok;

interface Run {
  readonly id: string;
  readonly height: number;
  readonly player: string;
  readonly score: number;
  readonly inputs: string;
  readonly replay: Replay;
}

// Ranked or set aside as a copy: a replay found the run valid. Refused for anything but `superseded`:
// invalid. Superseded, unchecked or skipped: nobody replayed it.
function knownVerdicts(settled: DaySettlement): ReadonlyMap<string, boolean> {
  const known = new Map<string, boolean>(settled.ranking.map((entry) => [entry.id, true]));
  for (const { id, reason } of settled.rejected) if (reason !== "superseded") known.set(id, reason === "copied-inputs");
  return known;
}

function runsOf(source: DaySource, known: ReadonlyMap<string, boolean>): ReadonlyMap<string, Run> {
  return new Map(
    source.replays.flatMap((entry): [string, Run][] => {
      const parsed = parseReplay(entry.replay);
      if (!parsed.ok || known.get(entry.id) === false) return [];
      const { player, score, inputs } = parsed.value;
      return [[entry.id, { id: entry.id, height: entry.height, player, score, inputs, replay: parsed.value }]];
    }),
  );
}

const shares = (run: Run, other: Run): boolean => run.inputs === other.inputs && run.player !== other.player;

/**
 * The `listed` and `block` disagreements that could change who is paid. Under a `block` one an item may be
 * older on another gateway, or absent; under a `listed` one, absent. Only a run some replay finds valid is
 * at stake, so a forgery listed by one gateway never blocks the day (STORAGE-VERIFIER-01). At stake:
 * - the payable run, and any valid link of its key;
 * - a linked run set aside as a copy that would be paid ahead of it, or with no payable run at all
 *   (STORAGE-VERIFIER-02): its own block, and every valid run of another key that holds its inputs from an older block;
 * - placed in two blocks, a valid run of another key holding the payable run's inputs: older, it would own them;
 * - placed in two blocks, a valid run of a linked key claiming the payable score behind it: older, it would come first.
 * A guest's run, ranked or not, is never paid: its own gap changes nothing.
 */
export function contestedDisagreements(source: DaySource, settled: DaySettlement, check: RunCheck): Disagreement[] {
  const known = knownVerdicts(settled);
  const runs = runsOf(source, known);
  const replayed = new Map<string, boolean>();
  const isValid = (run: Run): boolean => {
    const verdict = known.get(run.id) ?? replayed.get(run.id) ?? check(run.replay);
    replayed.set(run.id, verdict);
    return verdict;
  };
  const { payable } = settled;
  const paid = payable === null ? undefined : runs.get(payable.id);
  const linked = new Set(settled.links.accepted.map((a) => a.guest));
  const copied = new Set(settled.rejected.filter((r) => r.reason === "copied-inputs").map((r) => r.id));
  const setAside = [...runs.values()].filter((run) => copied.has(run.id) && linked.has(run.player) && (payable === null || compareClaims(run, payable) < 0));
  const brokenLinks = new Set(settled.links.rejected.map((l) => l.id));
  const guests = new Map(
    source.links.flatMap((entry): [string, string][] => {
      const parsed = parseLink(entry.link);
      return parsed.ok && !brokenLinks.has(entry.id) ? [[entry.id, parsed.value.guest]] : [];
    }),
  );

  const runAtStake = (run: Run, about: Disagreement["about"]): boolean => {
    if (run.id === paid?.id) return true;
    if (about === "block" && setAside.includes(run)) return true;
    const ownsSetAside = setAside.some((c) => shares(run, c) && run.height < c.height);
    const couldOwnPaid = about === "block" && paid !== undefined && shares(run, paid);
    const couldPass = about === "block" && payable !== null && run.score === payable.score && compareClaims(run, payable) > 0 && linked.has(run.player);
    return (ownsSetAside || couldOwnPaid || couldPass) && isValid(run);
  };
  const atStake = (d: Disagreement): boolean => {
    if (d.about === "metadata") return false;
    if (d.kind === "replay") {
      const run = runs.get(d.id);
      return run !== undefined && runAtStake(run, d.about);
    }
    const guest = guests.get(d.id);
    return guest !== undefined && guest === payable?.player;
  };
  return source.disagreements.filter(atStake);
}
