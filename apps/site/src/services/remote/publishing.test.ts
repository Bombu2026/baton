import { describe, expect, test } from 'bun:test';
import { passTheBaton } from '@baton/games/pass-the-baton';
import { fileRun } from '../filing';
import { runIdOf } from '../local-store';
import { botShift, DAY, localStack, player } from '../test-support';
import { publishingRuns } from './index';
import { createPublisher } from './publisher';

// Only a run that can still win goes to Arweave: a run of a key that is no better than the best run
// this key already published that day stays in this browser.
function rig() {
  const stack = localStack();
  const sent: string[] = [];
  const turbo = { up: true };
  const publisher = createPublisher({
    network: 'devnet',
    storage: stack.storage,
    build: (request) => Promise.resolve({ id: runIdOf(request.text).padEnd(43, 'a'), bytes: new Uint8Array([1]) }),
    send: (item) => {
      if (!turbo.up) return Promise.resolve({ ok: false, retryable: true, message: 'Arweave did not answer.' });
      sent.push(item.id);
      return Promise.resolve({ ok: true });
    },
    canSign: () => Promise.resolve(true),
    isOpen: () => true,
  });
  const filing = { ...stack.filing, store: publishingRuns(stack.store, publisher) };
  const play = async (style: 'perfect' | 'noisy', key = player(1)) => {
    const filed = await fileRun(passTheBaton, DAY, key, botShift(key, style), filing);
    await publisher.idle();
    return { id: filed.stored?.id ?? '', score: filed.replay.score };
  };
  return { play, publisher, sent, turbo };
}

describe('which daily runs go to Arweave', () => {
  test('a run no better than the best run its key published that day stays here', async () => {
    const { play, publisher, sent } = rig();
    const best = await play('perfect');
    const worse = await play('noisy');

    expect(worse.score).toBeLessThan(best.score);
    expect(sent).toHaveLength(1);
    expect(publisher.runState(best.id)).toEqual({ kind: 'sent' });
    expect(publisher.runState(worse.id)).toEqual({ kind: 'none' });
  });

  test('a run that beats the best published one goes', async () => {
    const { play, publisher, sent } = rig();
    await play('noisy');
    const better = await play('perfect');

    expect(sent).toHaveLength(2);
    expect(publisher.runState(better.id)).toEqual({ kind: 'sent' });
  });

  test('the best run of another key does not hold a run back', async () => {
    const { play, sent } = rig();
    await play('perfect', player(2));
    await play('noisy', player(1));

    expect(sent).toHaveLength(2);
  });

  test('a worse run goes when the better one never left: its send failed', async () => {
    const { play, publisher, sent, turbo } = rig();
    turbo.up = false;
    const best = await play('perfect');
    turbo.up = true;
    const worse = await play('noisy');

    expect(publisher.runState(best.id).kind).toBe('failed');
    expect(publisher.runState(worse.id)).toEqual({ kind: 'sent' });
    expect(sent).toHaveLength(1);
  });
});
