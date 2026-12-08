import { buildReplay, serializeReplay, verifyReplay, type GameModule, type GameRegistry, type Replay, type RunResult, type VerifyResult } from '@baton/engine';
import type { StoredReplay } from '@baton/verifier';
import { DAILY_CUTOFF_UTC } from './cutoff';
import type { LocalReplayStore } from './local-store';
import { UNREGISTERED_NOTE } from './messages';
import type { FilingStatus } from './types';

export interface FilingDeps {
  readonly registry: GameRegistry;
  readonly store: Pick<LocalReplayStore, 'file'>;
  readonly appSalt: Uint8Array;
}

export interface FiledRun {
  readonly replay: Replay;
  readonly text: string;
  readonly verdict: VerifyResult;
  /** Null whenever the run was not filed: rejected, refused by the browser, or past the cutoff. */
  readonly stored: StoredReplay | null;
  readonly status: FilingStatus;
  /** Words for the player when filing failed or had to repair the storage. */
  readonly note: string | null;
}

export const CLOSED_NOTE = `The daily shift closed at ${DAILY_CUTOFF_UTC} UTC before this run ended. It is verified but not filed.`;

const recoveryNote = (key: string): string =>
  `Some runs kept in this browser were unreadable. A copy of them is kept under "${key}" and this run was filed.`;

type Checked = Pick<FiledRun, 'replay' | 'text' | 'verdict' | 'stored'>;

function check(module: GameModule<unknown>, day: number, player: string, run: RunResult, deps: Pick<FilingDeps, 'registry' | 'appSalt'>): Checked {
  const replay = buildReplay(module, day, player, run);
  const verdict = verifyReplay(replay, deps.registry, { appSalt: deps.appSalt });
  return { replay, text: serializeReplay(replay), verdict, stored: null };
}

/** Simple mode before any address: the run is replayed and checked, never filed. */
export function checkRun(module: GameModule<unknown>, day: number, player: string, run: RunResult, deps: Pick<FilingDeps, 'registry' | 'appSalt'>): FiledRun {
  const base = check(module, day, player, run, deps);
  return base.verdict.ok ? { ...base, status: 'unregistered', note: UNREGISTERED_NOTE } : { ...base, status: 'rejected', note: null };
}

// Builds the replay of a finished run and replays it at once. It files the run only when it holds and
// `open` is true. A browser that refuses to keep it never costs the player the verified result.
export async function fileRun(
  module: GameModule<unknown>,
  day: number,
  player: string,
  run: RunResult,
  deps: FilingDeps,
  open = true,
): Promise<FiledRun> {
  const base = check(module, day, player, run, deps);
  const { replay, verdict } = base;
  if (!verdict.ok) return { ...base, status: 'rejected', note: null };
  if (!open) return { ...base, status: 'closed', note: CLOSED_NOTE };
  try {
    const receipt = await deps.store.file(replay);
    return { ...base, stored: receipt.stored, status: 'filed', note: receipt.recovered === null ? null : recoveryNote(receipt.recovered) };
  } catch (error: unknown) {
    return { ...base, status: 'failed', note: error instanceof Error ? error.message : String(error) };
  }
}
