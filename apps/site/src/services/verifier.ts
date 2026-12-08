import { parseReplay, verifyReplay, type GameRegistry } from '@baton/engine';
import type { LocalReplayStore } from './local-store';
import { parseMessage } from './messages';
import type { GameId, ReplayVerdict, ReplayVerifier } from './types';
import { verdictOf } from './verdict';

export interface VerifierDeps {
  readonly registry: GameRegistry;
  /** The registry a run's day is checked with: the engine the calendar pins for its game. Absent: `registry`. */
  readonly registryForDay?: (day: number) => GameRegistry;
  readonly appSalt: Uint8Array;
  readonly store: Pick<LocalReplayStore, 'latest'>;
  readonly gameTitle: (id: string) => string;
  readonly gameForDay: (day: number) => GameId;
}

// Only the surrounding blank space of a paste is dropped: the run itself must be its canonical text.
export function verifyText(json: string, deps: VerifierDeps): ReplayVerdict {
  const parsed = parseReplay(json.trim());
  if (!parsed.ok) return { kind: 'malformed', reason: parseMessage(parsed.error) };
  const replay = parsed.value;
  const result = verifyReplay(replay, deps.registryForDay?.(replay.day) ?? deps.registry, { appSalt: deps.appSalt });
  return verdictOf(replay, result, deps.gameTitle, deps.gameForDay(replay.day) === replay.game ? 'scheduled' : 'off-calendar');
}

export function createVerifier(deps: VerifierDeps): ReplayVerifier {
  return {
    verify: (json) => Promise.resolve().then(() => verifyText(json, deps)),
    lastRun: async () => {
      const last = await deps.store.latest();
      return last === null || typeof last.replay !== 'string' ? null : last.replay;
    },
  };
}
