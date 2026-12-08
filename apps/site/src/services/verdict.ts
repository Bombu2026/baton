import type { Replay, VerifyResult } from '@baton/engine';
import { dayFromNumber, formatDayLabel } from '../lib/time';
import { verifyMessage } from './messages';
import type { CalendarStatus, ReplayVerdict } from './types';

// Day number of 10000-01-01. Later days are valid in a run but no longer fit `YYYY-MM-DD`.
const LAST_PRINTABLE_DAY = 2_932_897;

export function dayLabelOf(day: number): string {
  return day < LAST_PRINTABLE_DAY ? formatDayLabel(dayFromNumber(day)) : `day ${day}`;
}

export function verdictOf(replay: Replay, result: VerifyResult, gameTitle: (id: string) => string, calendar: CalendarStatus): ReplayVerdict {
  if (result.ok) {
    return {
      kind: 'valid',
      game: replay.game,
      gameTitle: gameTitle(replay.game),
      dayLabel: dayLabelOf(replay.day),
      player: replay.player,
      score: result.score,
      calendar,
    };
  }
  const replayed = result.reason === 'score-mismatch' ? Number(result.detail) : null;
  return {
    kind: 'invalid',
    reasons: [verifyMessage(result)],
    claimedScore: replay.score,
    replayedScore: replayed !== null && Number.isSafeInteger(replayed) ? replayed : null,
  };
}
