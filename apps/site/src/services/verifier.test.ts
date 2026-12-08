import { describe, expect, test } from 'bun:test';
import { parseReplay, serializeReplay, type Replay } from '@baton/engine';
import { passTheBaton } from '@baton/games/pass-the-baton';
import { fileRun } from './filing';
import { botShift, DAY, localStack, player } from './test-support';
import { createVerifier } from './verifier';

async function filedRun(): Promise<{ readonly replay: Replay; readonly text: string; readonly verifier: ReturnType<typeof createVerifier> }> {
  const stack = localStack();
  const filed = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
  const verifier = createVerifier({ ...stack.filing, store: stack.store, gameTitle: stack.gameTitle, gameForDay: stack.gameForDay });
  return { replay: filed.replay, text: filed.text, verifier };
}

const edit = (replay: Replay, change: Readonly<Record<string, unknown>>): string => JSON.stringify({ ...replay, ...change });

describe('replay verifier', () => {
  test('accepts a run as filed and says it is the game of its day', async () => {
    const { replay, text, verifier } = await filedRun();

    const verdict = await verifier.verify(`${text}\n`);

    expect(verdict).toEqual({
      kind: 'valid',
      game: 'pass-the-baton',
      gameTitle: 'Pass the Baton',
      dayLabel: 'Mon 7 Dec 2026',
      player: player(1),
      score: replay.score,
      calendar: 'scheduled',
    });
  });

  test('says when a valid run is not the game the calendar schedules for its day', async () => {
    const stack = localStack();
    const filed = await fileRun(passTheBaton, DAY, player(1), botShift(player(1), 'noisy'), stack.filing);
    const verifier = createVerifier({ ...stack.filing, store: stack.store, gameTitle: stack.gameTitle, gameForDay: () => 'stack-ranking' });

    expect(await verifier.verify(filed.text)).toMatchObject({ kind: 'valid', calendar: 'off-calendar' });
  });

  test('refuses a copy that is not the canonical text, pretty-printed or with doubled keys', async () => {
    const { text, verifier } = await filedRun();
    const reason = 'This run is not in its canonical form. Paste it exactly as the site gave it, on one line.';

    expect(await verifier.verify(JSON.stringify(JSON.parse(text), null, 2))).toEqual({ kind: 'malformed', reason });
    expect(await verifier.verify(text.replace('"format":1', '"format":1,"format":1'))).toEqual({ kind: 'malformed', reason });
  });

  test('rejects a hand-edited score and says what the replay scored', async () => {
    const { replay, verifier } = await filedRun();

    const verdict = await verifier.verify(edit(replay, { score: replay.score + 1 }));

    expect(verdict).toEqual({
      kind: 'invalid',
      reasons: [`The replay scores ${replay.score}, not the score the run claims.`],
      claimedScore: replay.score + 1,
      replayedScore: replay.score,
    });
  });

  test('rejects a score above the maximum of the game', async () => {
    const { replay, verifier } = await filedRun();

    const verdict = await verifier.verify(edit(replay, { score: 99_999 }));

    expect(verdict.kind).toBe('invalid');
    if (verdict.kind === 'invalid') expect(verdict.reasons[0]).toContain('above the maximum');
  });

  test('rejects a run whose player was changed', async () => {
    const { replay, verifier } = await filedRun();

    const verdict = await verifier.verify(edit(replay, { player: player(2) }));

    expect(verdict.kind).toBe('invalid');
  });

  test('rejects a player that no wallet can own', async () => {
    const { replay, verifier } = await filedRun();
    const notAKey = 'Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpumq';

    const verdict = await verifier.verify(edit(replay, { player: notAKey }));

    expect(verdict).toMatchObject({ kind: 'invalid' });
    if (verdict.kind === 'invalid') expect(verdict.reasons[0]).toStartWith('"player" is not a usable Solana address');
  });

  test('rejects a player that is a weak point of the curve', async () => {
    const { replay, verifier } = await filedRun();

    const verdict = await verifier.verify(edit(replay, { player: '1'.repeat(32) }));

    expect(verdict.kind).toBe('invalid');
    if (verdict.kind === 'invalid') expect(verdict.reasons[0]).toContain('weak point');
  });

  test('explains a malformed paste instead of replaying it', async () => {
    const { replay, verifier } = await filedRun();

    expect(await verifier.verify('{"format":1')).toEqual({
      kind: 'malformed',
      reason: 'That is not valid JSON. Paste the whole run, braces included.',
    });
    expect(await verifier.verify(edit(replay, { bonus: 1 }))).toEqual({
      kind: 'malformed',
      reason: 'Unexpected field "bonus". A run has exactly ten fields.',
    });
    const withoutScore = Object.fromEntries(Object.entries(replay).filter(([key]) => key !== 'score'));
    expect(await verifier.verify(JSON.stringify(withoutScore))).toEqual({ kind: 'malformed', reason: 'Missing field "score".' });
  });

  test('names an unknown game', async () => {
    const { replay, verifier } = await filedRun();

    const verdict = await verifier.verify(edit(replay, { game: 'payroll-admin' }));

    expect(verdict).toMatchObject({ kind: 'invalid', reasons: ['Unknown game "payroll-admin". This site has no engine for it.'] });
  });

  test('loads the last run filed in this browser', async () => {
    const empty = localStack();
    const none = createVerifier({ ...empty.filing, store: empty.store, gameTitle: empty.gameTitle, gameForDay: empty.gameForDay });
    const { text, verifier } = await filedRun();

    expect(await none.lastRun()).toBeNull();
    const last = await verifier.lastRun();
    expect(last).toBe(text);
    const parsed = parseReplay(last ?? '');
    expect(parsed.ok && serializeReplay(parsed.value)).toBe(text);
  });
});
