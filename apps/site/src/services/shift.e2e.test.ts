import { describe, expect, test } from 'bun:test';
import { parseReplay, serializeReplay } from '@baton/engine';
import { passTheBaton } from '@baton/games/pass-the-baton';
import { fileRun } from './filing';
import { botShift, DAY, DAY_TEXT, localStack, player } from './test-support';
import { createVerifier } from './verifier';

// A whole shift without a DOM: the bot plays Pass the Baton, the run is built, replayed,
// filed in a localStorage-like store, ranked, then pasted into the verifier.
describe('a shift of Pass the Baton, end to end', () => {
  test('the bot run is verified, filed and tops the board', async () => {
    const stack = localStack();
    const shift = botShift(player(1), 'noisy');

    const filed = await fileRun(passTheBaton, DAY, player(1), shift, stack.filing);

    expect(filed.verdict).toEqual({ ok: true, score: shift.score, stateHash: shift.stateHash, ticks: shift.ticks });
    expect(filed.stored).not.toBeNull();
    const board = await stack.leaderboard.list(DAY_TEXT);
    expect(board.game).toBe('pass-the-baton');
    expect(board.entries[0]).toEqual({
      rank: 1,
      player: player(1),
      wallet: null,
      mine: false,
      payable: false,
      score: shift.score,
      status: 'verified',
      runId: filed.stored?.id ?? '',
    });
  });

  test('a better run from another employee takes the top spot', async () => {
    const stack = localStack();
    const noisy = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const perfect = await fileRun(passTheBaton, DAY, player(2), botShift(player(2), 'perfect'), stack.filing);

    const board = await stack.leaderboard.list(DAY_TEXT, 'pass-the-baton');

    expect(perfect.replay.score).toBe(passTheBaton.definition.maxScore);
    expect(board.entries.map((entry) => [entry.rank, entry.runId])).toEqual([
      [1, perfect.stored?.id ?? ''],
      [2, noisy.stored?.id ?? ''],
    ]);
  });

  test('the filed run verifies when pasted back, and fails once its player is changed', async () => {
    const stack = localStack();
    const filed = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const verifier = createVerifier({ ...stack.filing, store: stack.store, gameTitle: stack.gameTitle, gameForDay: stack.gameForDay });

    const pasted = await verifier.verify(filed.text);
    const stolen = await verifier.verify(serializeReplay({ ...filed.replay, player: player(3) }));

    expect(pasted.kind).toBe('valid');
    expect(stolen.kind).toBe('invalid');
  });

  test('a run whose player was swapped is shown as diverged, never ranked', async () => {
    const stack = localStack();
    const honest = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const parsed = parseReplay(honest.text);
    if (!parsed.ok) throw new Error('the filed run does not parse');
    await stack.store.publish({ ...parsed.value, player: player(4), score: passTheBaton.definition.maxScore });

    const board = await stack.leaderboard.list(DAY_TEXT);

    expect(board.entries.map((entry) => [entry.rank, entry.player, entry.status])).toEqual([
      [1, player(1), 'verified'],
      [null, player(4), 'diverged'],
    ]);
  });
});
