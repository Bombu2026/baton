import {
  base64UrlDecode,
  checkEvents,
  decodeInputs,
  engineId,
  parsePubkey,
  parseReplay,
  serializeReplay,
  type GameDefinition,
  type GameRegistry,
  type Replay,
  type VerifyReason,
} from "@baton/engine";
import type { StoredReplay } from "./store";
import type { Candidate, RejectedEntry } from "./rank-types";

export type Screened = { readonly candidate: Candidate } | { readonly rejected: RejectedEntry };

/** What every deposit carries besides its content: an id and the block height it landed at. */
export interface Deposit {
  readonly id: string;
  readonly height: number;
}

export const isValidEntry = (entry: Deposit): boolean =>
  typeof entry.id === "string" && entry.id.length > 0 && Number.isSafeInteger(entry.height) && entry.height >= 0;

// Text is compared as deposited; an object by its canonical form.
function contentOf(replay: unknown): string {
  if (typeof replay === "string") return replay;
  const parsed = parseReplay(replay);
  return parsed.ok ? serializeReplay(parsed.value) : `invalid:${parsed.error.code}`;
}

const earliest = <T extends Deposit>(group: readonly T[]): T =>
  group.reduce((best, entry) => (isValidEntry(entry) && (!isValidEntry(best) || entry.height < best.height) ? entry : best));

// Union semantics: copies of one id from several gateways, or deposits of the same content, merge
// when their content is identical and keep the lowest height. Different content voids the id.
export function mergeDeposits<T extends Deposit>(entries: readonly T[], content: (entry: T) => string): { readonly unique: T[]; readonly conflicts: string[] } {
  const groups = new Map<string, T[]>();
  for (const entry of entries) groups.set(String(entry.id), [...(groups.get(String(entry.id)) ?? []), entry]);
  const unique: T[] = [];
  const conflicts: string[] = [];
  for (const [id, group] of groups) {
    if (new Set(group.map(content)).size === 1) unique.push(earliest(group));
    else conflicts.push(id);
  }
  return { unique, conflicts };
}

export function mergeById(entries: readonly StoredReplay[]): { readonly unique: StoredReplay[]; readonly conflicts: string[] } {
  return mergeDeposits(entries, (entry) => contentOf(entry.replay));
}

export interface ScreenScope {
  readonly day: number;
  readonly game: string;
  readonly registry: GameRegistry;
}

// What `verifyReplay` refuses before it simulates. Checked here, none of it spends the replay budget.
function staticFault(replay: Replay, def: GameDefinition<unknown>): VerifyReason | null {
  if (replay.engine !== engineId(def)) return "engine-mismatch";
  if (replay.tickRate !== def.tickRate) return "tick-rate-mismatch";
  if (replay.score > def.maxScore) return "score-above-max";
  if (!parsePubkey(replay.player).ok) return "invalid-player";
  const bytes = base64UrlDecode(replay.inputs);
  const events = bytes.ok ? decodeInputs(bytes.value) : null;
  if (events === null || !events.ok) return "invalid-inputs";
  return checkEvents(def, events.value, replay.ticks) === null ? null : "replay-rejected";
}

// The cheap checks, before any replay.
export function screen(entry: StoredReplay, scope: ScreenScope): Screened {
  const id = String(entry.id);
  if (!isValidEntry(entry)) return { rejected: { id, reason: "bad-entry" } };
  const parsed = parseReplay(entry.replay);
  if (!parsed.ok) return { rejected: { id, reason: `parse-${parsed.error.code}` } };
  const replay = parsed.value;
  if (replay.day !== scope.day) return { rejected: { id, reason: "wrong-day" } };
  if (replay.game !== scope.game) return { rejected: { id, reason: "wrong-game" } };
  const def = scope.registry.get(replay.game);
  if (def === undefined) return { rejected: { id, reason: "unknown-game" } };
  const fault = staticFault(replay, def);
  if (fault !== null) return { rejected: { id, reason: fault } };
  return { candidate: { id, height: entry.height, replay } };
}
