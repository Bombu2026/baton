import { describe, expect, test } from 'bun:test';
import { TURBO_UPLOAD_URL, type Fetch } from '@baton/storage';
import { NOON, player } from '../test-support';
import { buildItem, type BuiltItem } from './deposit-build';
import { fakeArweave } from './fake-arweave';
import { KEEPALIVE_BUDGET, keepaliveSender, sendItem } from './turbo-send';
import { runText } from './test-runs';

const POW_BITS = 4;

async function item() {
  return buildItem({ kind: 'replay', text: runText(player(1)), network: 'devnet', powBits: POW_BITS });
}

interface Seen {
  readonly keepalive: (boolean | undefined)[];
  readonly fetch: Fetch;
}

function watching(inner: Fetch): Seen {
  const keepalive: (boolean | undefined)[] = [];
  return {
    keepalive,
    fetch: (url, init) => {
      keepalive.push(init?.keepalive);
      return inner(url, init);
    },
  };
}

const sized = (bytes: number): BuiltItem => ({ id: 'k'.repeat(43), bytes: new Uint8Array(bytes) });

describe('sending with keepalive, so the upload outlives a closed tab', () => {
  test('asks the browser to finish a small upload after the page is gone', async () => {
    const arweave = fakeArweave({ now: () => NOON });
    const seen = watching(arweave.fetch);

    expect(await keepaliveSender(seen.fetch)(await item())).toEqual({ ok: true });
    expect(seen.keepalive).toEqual([true]);
  });

  test('sends an item past the keepalive budget as a plain request', async () => {
    const seen = watching(() => Promise.resolve(new Response('{}', { status: 400 })));

    await keepaliveSender(seen.fetch)(sized(KEEPALIVE_BUDGET + 1));

    expect(seen.keepalive).toEqual([undefined]);
  });

  test('items in flight share the budget', async () => {
    const answers: (() => void)[] = [];
    let holding = true;
    const refused = (): Response => new Response('{}', { status: 400 });
    const seen = watching(() => (holding ? new Promise<Response>((resolve) => answers.push(() => resolve(refused()))) : Promise.resolve(refused())));
    const send = keepaliveSender(seen.fetch);
    const half = KEEPALIVE_BUDGET / 2 + 1;

    const both = Promise.all([send(sized(half)), send(sized(half))]);
    await Bun.sleep(1);
    holding = false;
    for (const answer of answers) answer();
    await both;
    await send(sized(half));

    expect(seen.keepalive).toEqual([true, undefined, true]);
  });

  test('sends again as a plain request when the browser refuses keepalive', async () => {
    const arweave = fakeArweave({ now: () => NOON });
    const seen = watching((url, init) => (init?.keepalive === true ? Promise.reject(new TypeError('Failed to fetch')) : arweave.fetch(url, init)));

    expect(await keepaliveSender(seen.fetch)(await item())).toEqual({ ok: true });
    expect(seen.keepalive).toEqual([true, undefined]);
    expect(arweave.items.size).toBe(1);
  });
});

describe('sending an item to Turbo', () => {
  test('posts the very bytes that were built and reads the receipt', async () => {
    const arweave = fakeArweave({ now: () => NOON });
    const built = await item();

    expect(await sendItem(built, arweave.fetch)).toEqual({ ok: true });
    expect(arweave.requests).toEqual([`POST ${TURBO_UPLOAD_URL}/v1/tx`]);
    expect(arweave.items.get(built.id)?.bytes).toEqual(built.bytes);
  });

  test('takes a 202 on a second send as done: Turbo already holds the item', async () => {
    const arweave = fakeArweave({ now: () => NOON });
    const built = await item();
    await sendItem(built, arweave.fetch);

    expect(await sendItem(built, arweave.fetch)).toEqual({ ok: true });
    expect(arweave.items.size).toBe(1);
  });

  test('says when to try again and when not to', async () => {
    const arweave = fakeArweave({ now: () => NOON });
    const built = await item();

    arweave.failTurbo(503);
    expect(await sendItem(built, arweave.fetch)).toEqual({ ok: false, retryable: true, message: 'Arweave did not answer.' });
    arweave.failTurbo(402);
    expect(await sendItem(built, arweave.fetch)).toEqual({ ok: false, retryable: false, message: 'Arweave asked for payment.' });
    arweave.failTurbo(400);
    expect(await sendItem(built, arweave.fetch)).toEqual({ ok: false, retryable: false, message: 'Arweave refused it.' });
    arweave.failTurbo(null);
    arweave.takeDown(new URL(TURBO_UPLOAD_URL).origin);
    expect(await sendItem(built, arweave.fetch)).toEqual({ ok: false, retryable: true, message: 'Arweave did not answer.' });
  });
});
