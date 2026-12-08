import { describe, expect, test } from 'bun:test';
import { endSummary, getGame, getHostedGame } from '@baton/games';
import { passTheBaton } from '@baton/games/pass-the-baton';
import type { KeyValueStorage } from './local-store';
import { createSession, type SessionDeps } from './session';
import { DAY, DAY_TEXT, driveShift, localStack, manualClock, NOON, perfectTaps, stubStage, untilStarted } from './test-support';
import type { GameId, PlayOptions, PlayResult } from './types';

// The key this browser plays under: its guest key.
async function guestKey(session: ReturnType<typeof createSession>): Promise<string> {
  const state = await session.identity();
  if (state.kind === 'simple') throw new Error('expected a guest identity');
  return state.guest;
}

describe('game session', () => {
  test('runs a real shift frame by frame, then replays, files and ranks it', async () => {
    const stack = localStack();
    const clock = manualClock();
    const stage = stubStage();
    const session = createSession({ ...stack.sessionDeps, getGame, now: () => NOON, clock: clock.clock, mountCanvas: stage.mount });
    const key = await guestKey(session);
    const scores: number[] = [];

    const result = await driveShift(
      () => session.play({} as HTMLElement, 'pass-the-baton', { onScore: (score) => scores.push(score) }),
      clock,
      stage,
      perfectTaps(key),
    );

    expect(result).toMatchObject({ game: 'pass-the-baton', day: DAY_TEXT, player: key, score: passTheBaton.definition.maxScore });
    expect(result.verdict).toMatchObject({ kind: 'valid', score: passTheBaton.definition.maxScore, calendar: 'scheduled' });
    expect(result).toMatchObject({ mode: 'daily', filing: 'filed' });
    expect(scores.at(-1)).toBe(passTheBaton.definition.maxScore);
    expect(stage.listeners.size).toBe(0);
    const board = await stack.leaderboard.list(DAY_TEXT);
    expect(board.entries[0]).toMatchObject({ rank: 1, runId: result.runId, player: key });
    expect(JSON.parse(result.replay)).toMatchObject({ format: 1, engine: 'pass-the-baton@1', player: key });
  });

  test("plays the site's hosted game, hands it the start tap, and says how the run ended", async () => {
    const stack = localStack();
    const clock = manualClock();
    const stage = stubStage();
    const session = createSession({ ...stack.sessionDeps, getGame: getHostedGame, summarize: endSummary, now: () => NOON, clock: clock.clock, mountCanvas: stage.mount });
    const key = await guestKey(session);
    let listening = 0;

    const result = await driveShift(
      () => session.play({} as HTMLElement, 'pass-the-baton', { onStart: () => (listening = stage.listeners.size) }),
      clock,
      stage,
      perfectTaps(key),
    );

    expect(listening).toBeGreaterThan(0);
    expect(result.score).toBe(passTheBaton.definition.maxScore);
    expect(result.summary).toEqual({ headline: 'Shift complete', facts: ['24 of 24 perfect', 'best streak 24', '0 drops'] });
  });

  test('stops the loop and the input when the player leaves mid-shift', async () => {
    const stack = localStack();
    const clock = manualClock();
    const stage = stubStage();
    const session = createSession({ ...stack.sessionDeps, getGame, now: () => NOON, clock: clock.clock, mountCanvas: stage.mount });
    const leave = new AbortController();

    const shift = session.play({} as HTMLElement, 'pass-the-baton', { signal: leave.signal });
    await untilStarted(shift, clock.waiting);
    for (let i = 0; i < 30; i++) clock.frame();
    leave.abort();

    await expect(shift).rejects.toMatchObject({ name: 'AbortError' });
    expect(clock.frame()).toBe(false);
    expect(stage.listeners.size).toBe(0);
    expect(await stack.store.latest()).toBeNull();
  });
});

const at = (hours: number, minutes: number): number => DAY * 86_400_000 + (hours * 60 + minutes) * 60_000;

// A session on a fresh local stack whose shifts run to the end, tapping like the perfect bot or not at all.
function harness(overrides: Partial<SessionDeps> = {}, storage?: KeyValueStorage) {
  const stack = localStack(storage);
  const clock = manualClock();
  const stage = stubStage();
  const session = createSession({ ...stack.sessionDeps, getGame, now: () => NOON, clock: clock.clock, mountCanvas: stage.mount, ...overrides });
  const play = async (gameId: GameId, options: PlayOptions = {}, perfect = false): Promise<PlayResult> => {
    const taps = perfect ? perfectTaps(await guestKey(session)) : new Set<number>();
    return driveShift(() => session.play({} as HTMLElement, gameId, options), clock, stage, taps);
  };
  return { stack, session, play };
}

describe('test shifts', () => {
  test('are filed apart: never on the daily board, always on the practice board', async () => {
    const { stack, play } = harness();

    const result = await play('pass-the-baton', { mode: 'test' }, true);

    expect(result).toMatchObject({ mode: 'test', filing: 'filed', score: passTheBaton.definition.maxScore });
    expect((await stack.leaderboard.list(DAY_TEXT)).entries).toEqual([]);
    expect(await stack.store.latest()).toBeNull();
    const practice = await stack.leaderboard.practice(DAY_TEXT, 'pass-the-baton');
    expect(practice.entries[0]).toMatchObject({ rank: 1, runId: result.runId, player: result.player, mine: true });
  });

  test('play any game, scheduled or not', async () => {
    const { stack, play } = harness({ gameForDay: () => 'suggestion-box' });

    const result = await play('pass-the-baton', { mode: 'test' });

    expect(result.verdict).toMatchObject({ kind: 'valid', calendar: 'off-calendar' });
    expect((await stack.leaderboard.practice(DAY_TEXT, 'pass-the-baton')).entries).toHaveLength(1);
  });

  test('run under the guest key of the browser, like daily shifts', async () => {
    const { session, play } = harness();

    const result = await play('pass-the-baton', { mode: 'test' });

    expect(result.player).toBe(await guestKey(session));
    expect(JSON.parse(result.replay).player).toBe(result.player);
  });
});

describe('daily shifts', () => {
  test("refuse a game that is not today's", async () => {
    const { play } = harness({ gameForDay: () => 'suggestion-box' });

    await expect(play('pass-the-baton')).rejects.toThrow("not today's game");
  });

  test('refuse to start from 23:45 UTC', async () => {
    const { stack, play } = harness({ now: () => at(23, 45) });

    await expect(play('pass-the-baton')).rejects.toThrow('23:45 UTC');
    expect(await stack.store.latest()).toBeNull();
  });

  test('that end after 23:45 UTC are verified but not filed', async () => {
    const times = [at(23, 44), at(23, 46)];
    const { stack, play } = harness({ now: () => times.shift() ?? at(23, 46) });

    const result = await play('pass-the-baton');

    expect(result).toMatchObject({ filing: 'closed', runId: null });
    expect(result.verdict.kind).toBe('valid');
    expect(result.filingNote).toContain('23:45 UTC');
    expect(await stack.store.latest()).toBeNull();
  });

  test('keep the verified score and the run when the browser storage is full', async () => {
    const full: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    const { play } = harness({}, full);

    const result = await play('pass-the-baton', {}, true);

    expect(result).toMatchObject({ score: passTheBaton.definition.maxScore, runId: null, filing: 'failed' });
    expect(result.verdict.kind).toBe('valid');
    expect(result.filingNote).toContain('This browser refused to keep the run');
    expect(JSON.parse(result.replay)).toMatchObject({ player: result.player, score: passTheBaton.definition.maxScore });
  });
});
