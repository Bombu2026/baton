import { describe, expect, test } from 'bun:test';
import { APP_SALT_DEV, type GameModule, type GameRegistry } from '@baton/engine';
import { getHostedGame, registry } from '@baton/games';
import { passTheBaton } from '@baton/games/pass-the-baton';
import { fileRun } from './filing';
import { createLeaderboard } from './leaderboard';
import { createSession } from './session';
import { botShift, DAY, DAY_TEXT, driveShift, localStack, manualClock, NOON, perfectTaps, player, stubStage } from './test-support';
import { createVerifier } from './verifier';

// Pass the Baton moved on to a new version after the calendar pinned DAY to the old one.
const bump = <S>(module: GameModule<S>): GameModule<S> => ({ ...module, definition: { ...module.definition, version: module.definition.version + 1 } });
const pinnedHosted = getHostedGame('pass-the-baton')!;
const currentHosted = bump(pinnedHosted);
const current: GameRegistry = new Map([...registry, ['pass-the-baton', bump(passTheBaton).definition]]);
const pinnedEngine = `pass-the-baton@${passTheBaton.definition.version}`;
const dayRegistry = (day: number): GameRegistry => {
  if (day !== DAY) throw new RangeError(`day ${day} is not pinned in this test`);
  return registry;
};

describe('a day the calendar pins to an older engine of its game', () => {
  test('is played on that engine, filed and ranked, while the game moved on', async () => {
    const stack = localStack();
    const clock = manualClock();
    const stage = stubStage();
    const getGame = (id: string): GameModule<unknown> | undefined => (id === 'pass-the-baton' ? currentHosted : getHostedGame(id));
    const session = createSession({
      ...stack.sessionDeps,
      registry: current,
      registryForDay: dayRegistry,
      getGame,
      pinnedGame: () => pinnedHosted,
      now: () => NOON,
      clock: clock.clock,
      mountCanvas: stage.mount,
    });
    const state = await session.identity();
    if (state.kind === 'simple') throw new Error('expected a guest identity');

    const result = await driveShift(() => session.play({} as HTMLElement, 'pass-the-baton'), clock, stage, perfectTaps(state.guest));

    expect(JSON.parse(result.replay)).toMatchObject({ engine: pinnedEngine });
    expect(result).toMatchObject({ filing: 'filed', verdict: { kind: 'valid', calendar: 'scheduled' } });
  });

  test('ranks its runs on the daily and the practice boards with that engine', async () => {
    const stack = localStack();
    await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'perfect'), stack.filing);
    await fileRun(passTheBaton, DAY, player(2), botShift(player(2), 'noisy'), { ...stack.filing, store: stack.practiceStore });
    const deps = { ...stack, registry: current, registryForDay: dayRegistry, appSalt: APP_SALT_DEV, me: stack.identity.peek };
    const board = createLeaderboard(deps);

    const daily = await board.list(DAY_TEXT);
    const practice = await board.practice(DAY_TEXT, 'pass-the-baton');

    expect(daily.entries.map((entry) => [entry.rank, entry.player])).toEqual([[1, player(1)]]);
    expect(practice.entries.map((entry) => [entry.rank, entry.player])).toEqual([[1, player(2)]]);
  });

  test('verifies a pasted run of that day with that engine', async () => {
    const stack = localStack();
    const filed = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const verifier = createVerifier({ ...stack.filing, registry: current, registryForDay: dayRegistry, store: stack.store, gameTitle: stack.gameTitle, gameForDay: stack.gameForDay });

    expect(await verifier.verify(filed.text)).toMatchObject({ kind: 'valid', calendar: 'scheduled' });
  });
});
