import { base64UrlEncode } from '@baton/engine';
import { itemIdOf, type Fetch, type Tag } from '@baton/storage';

// Test stand-in for Turbo and the two gateways, behind one fetch. Turbo only sees bytes: it reads
// them as ANS-104, as the real service does. Uploaded items wait until `mine()` puts them in the
// tip block. Blocks come every two minutes from height 0 at the epoch, so the clock sets the tip.

export interface HostedItem {
  readonly id: string;
  readonly signature: Uint8Array;
  readonly owner: Uint8Array;
  readonly tags: readonly Tag[];
  readonly data: Uint8Array;
  readonly bytes: Uint8Array;
  readonly height: number | null;
}

export interface FakeArweaveOptions {
  readonly now: () => number;
}

export interface FakeArweave {
  readonly fetch: Fetch;
  /** "METHOD url" of every request, in order. */
  readonly requests: string[];
  /** Every item Turbo took, by id. */
  readonly items: ReadonlyMap<string, HostedItem>;
  /** Puts every pending item in the tip block. */
  mine(): void;
  /** Turbo answers this status with no body; null restores it. */
  failTurbo(status: number | null): void;
  /** Requests to this origin throw, like a host that does not answer. */
  takeDown(origin: string): void;
}

export const BLOCK_SECONDS = 120;
const SIG_BYTES = 64;
const OWNER_BYTES = 32;
const HEADER_BYTES = 2 + SIG_BYTES + OWNER_BYTES + 2 + 16;

const u64 = (bytes: Uint8Array, at: number): number => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at, true);

function readLong(bytes: Uint8Array, at: number): { readonly value: number; readonly next: number } {
  let value = 0;
  let scale = 1;
  let i = at;
  for (;;) {
    const byte = bytes[i++]!;
    value += (byte & 0x7f) * scale;
    if (byte < 0x80) return { value: value / 2, next: i };
    scale *= 128;
  }
}

function readTags(bytes: Uint8Array): Tag[] {
  const tags: Tag[] = [];
  if (bytes.length === 0) return tags;
  const text = new TextDecoder();
  let at = 0;
  for (;;) {
    const count = readLong(bytes, at);
    at = count.next;
    if (count.value === 0) return tags;
    for (let n = 0; n < count.value; n++) {
      const fields: string[] = [];
      for (const _ of [0, 1]) {
        const length = readLong(bytes, at);
        fields.push(text.decode(bytes.subarray(length.next, length.next + length.value)));
        at = length.next + length.value;
      }
      tags.push({ name: fields[0]!, value: fields[1]! });
    }
  }
}

// Signature type 4, no target, no anchor: the only shape our items take.
export function readItem(bytes: Uint8Array): HostedItem {
  if (bytes.length < HEADER_BYTES || bytes[0] !== 4 || bytes[1] !== 0 || bytes[98] !== 0 || bytes[99] !== 0) throw new Error('not a type 4 data item');
  const signature = bytes.slice(2, 2 + SIG_BYTES);
  const owner = bytes.slice(2 + SIG_BYTES, 2 + SIG_BYTES + OWNER_BYTES);
  const tagBytes = u64(bytes, 108);
  const tags = readTags(bytes.subarray(HEADER_BYTES, HEADER_BYTES + tagBytes));
  return { id: itemIdOf(signature), signature, owner, tags, data: bytes.slice(HEADER_BYTES + tagBytes), bytes: bytes.slice(), height: null };
}

interface GraphqlBody {
  readonly query: string;
  readonly variables: {
    readonly tags?: readonly { readonly name: string; readonly values: readonly string[] }[];
    readonly block?: { readonly min: number; readonly max: number } | null;
    readonly min?: number | null;
    readonly max?: number | null;
  };
}

const node = (item: HostedItem, height: number) => ({
  id: item.id,
  signature: base64UrlEncode(item.signature),
  owner: { key: base64UrlEncode(item.owner) },
  recipient: '',
  anchor: '',
  data: { size: String(item.data.length) },
  tags: item.tags,
  block: { height, timestamp: height * BLOCK_SECONDS },
});

export function fakeArweave(options: FakeArweaveOptions): FakeArweave {
  const items = new Map<string, HostedItem>();
  const requests: string[] = [];
  const down = new Set<string>();
  let turboStatus: number | null = null;
  const tip = (): number => Math.floor(options.now() / 1000 / BLOCK_SECONDS);

  function blocks(vars: GraphqlBody['variables']): Response {
    const top = Math.min(vars.max ?? tip(), tip());
    const edges = top >= (vars.min ?? 0) ? [{ node: { height: top, timestamp: top * BLOCK_SECONDS } }] : [];
    return Response.json({ data: { blocks: { edges } } });
  }

  function transactions(vars: GraphqlBody['variables']): Response {
    const range = vars.block ?? { min: 0, max: tip() };
    const listed = [...items.values()]
      .filter((item) => item.height !== null && item.height >= range.min && item.height <= range.max)
      .filter((item) => (vars.tags ?? []).every((f) => item.tags.some((t) => t.name === f.name && f.values.includes(t.value))))
      .sort((a, b) => (a.height ?? 0) - (b.height ?? 0) || (a.id < b.id ? -1 : 1));
    const edges = listed.map((item, index) => ({ cursor: String(index), node: node(item, item.height ?? 0) }));
    return Response.json({ data: { transactions: { pageInfo: { hasNextPage: false }, edges } } });
  }

  function upload(bytes: Uint8Array): Response {
    if (turboStatus !== null) return new Response('', { status: turboStatus });
    const item = readItem(bytes);
    if (items.has(item.id)) return new Response('', { status: 202, statusText: 'Data Item Exists' });
    items.set(item.id, item);
    return Response.json({ id: item.id, timestamp: options.now(), deadlineHeight: tip() + 200, winc: '0' });
  }

  const fetch: Fetch = async (url, init) => {
    const target = new URL(url);
    const method = init?.method ?? 'GET';
    requests.push(`${method} ${url}`);
    if (down.has(target.origin)) throw new TypeError('Failed to fetch');
    if (method === 'POST' && target.pathname === '/v1/tx') return upload(new Uint8Array(init?.body as Uint8Array));
    if (method === 'POST' && target.pathname === '/graphql') {
      const body = JSON.parse(String(init?.body)) as GraphqlBody;
      return /\bblocks\(/.test(body.query) ? blocks(body.variables) : transactions(body.variables);
    }
    const raw = /^\/raw\/([A-Za-z0-9_-]{43})$/.exec(target.pathname);
    const item = raw === null ? undefined : items.get(raw[1]!);
    return item === undefined || item.height === null ? new Response('', { status: 404 }) : new Response(new Uint8Array(item.data));
  };

  return {
    fetch,
    requests,
    items,
    mine() {
      for (const [id, item] of items) if (item.height === null) items.set(id, { ...item, height: tip() });
    },
    failTurbo(status) {
      turboStatus = status;
    },
    takeDown(origin) {
      down.add(origin);
    },
  };
}
