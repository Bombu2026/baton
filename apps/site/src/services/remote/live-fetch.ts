import { MAX_REPLAY_BYTES } from '@baton/engine';
import { BLOCK_QUERY, parseBlock, SECONDS_PER_DAY, type BlockRef, type Fetch } from '@baton/storage';

// The fetch `readDay` gets for the live board. Three things, all on block and data answers:
//
// 1. `readDay` lists a day only once a gateway holds a block past its end, so today reads `behind`.
//    For the board, the tip of a gateway that is still inside the day is shown as a block dated at
//    the day's end, at a fixed height well past the tip. The heights between are shown the same way.
//    The listing then runs to the real tip. The verifier reads a finished day without any of this.
// 2. The fixed height keeps the block searches on the same path from one read to the next, and a
//    block well under the tip never changes: those answers are kept, so a refresh asks a few blocks.
// 3. An item's data never changes: it is fetched once.

/** A block this far under the tip is final enough to keep. */
const CONFIRMATIONS = 20;
/** Far more blocks than a day holds (about 720), so the fixed height stays past the tip all day. */
const HEADROOM = 2048;
const MAX_KEPT_BLOCKS = 4096;
const MAX_KEPT_DATA_BYTES = 8 * 1024 * 1024;
const RAW_PATH = /^\/raw\/[A-Za-z0-9_-]{43}$/;

interface BlockAsk {
  readonly min: number | null;
  readonly max: number | null;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isHeight = (value: unknown): value is number | null => value === null || (typeof value === 'number' && Number.isSafeInteger(value));

function blockAsk(init: RequestInit | undefined): BlockAsk | null {
  if (typeof init?.body !== 'string') return null;
  let body: unknown;
  try {
    body = JSON.parse(init.body);
  } catch {
    return null;
  }
  if (!isObject(body) || body.query !== BLOCK_QUERY || !isObject(body.variables)) return null;
  const { min, max } = body.variables;
  return isHeight(min) && isHeight(max) ? { min, max } : null;
}

const blockAnswer = (block: BlockRef): Response => Response.json({ data: { blocks: { edges: [{ node: block }] } } });

async function readJson(response: Response): Promise<{ readonly text: string; readonly value: unknown }> {
  const text = await response.text();
  try {
    return { text, value: JSON.parse(text) };
  } catch {
    return { text, value: null };
  }
}

const again = (text: string, response: Response): Response => new Response(text, { status: response.status, statusText: response.statusText, headers: response.headers });

function keep<V>(map: Map<string, V>, key: string, value: V, max: number): void {
  map.set(key, value);
  for (const old of [...map.keys()].slice(0, Math.max(0, map.size - max))) map.delete(old);
}

export function liveFetch(fetch: Fetch): (day: number) => Fetch {
  const blocks = new Map<string, BlockRef>();
  const tips = new Map<string, number>();
  const tops = new Map<string, number>();
  const data = new Map<string, Uint8Array>();
  let dataBytes = 0;

  const endOf = (day: number): number => (day + 1) * SECONDS_PER_DAY;

  function topOf(origin: string, day: number, tip: number): number {
    const key = `${origin} ${day}`;
    const known = tops.get(key);
    if (known !== undefined && known > tip) return known;
    keep(tops, key, tip + HEADROOM, MAX_KEPT_BLOCKS);
    return tip + HEADROOM;
  }

  async function tip(origin: string, day: number, url: string, init: RequestInit | undefined): Promise<Response> {
    const response = await fetch(url, init);
    if (!response.ok) return response;
    const { text, value } = await readJson(response);
    const block = parseBlock(value);
    if (!block.ok || block.value === null) return again(text, response);
    tips.set(origin, block.value.height);
    if (block.value.timestamp >= endOf(day)) return again(text, response);
    return blockAnswer({ height: topOf(origin, day, block.value.height), timestamp: endOf(day) });
  }

  async function height(origin: string, day: number, at: number, url: string, init: RequestInit | undefined): Promise<Response> {
    const kept = blocks.get(`${origin} ${at}`);
    if (kept !== undefined) return blockAnswer(kept);
    const top = tops.get(`${origin} ${day}`);
    const known = tips.get(origin);
    if (known !== undefined && top !== undefined && at > known && at <= top) return blockAnswer({ height: at, timestamp: endOf(day) });
    const response = await fetch(url, init);
    if (!response.ok) return response;
    const { text, value } = await readJson(response);
    const block = parseBlock(value);
    if (block.ok && block.value !== null && known !== undefined && block.value.height <= known - CONFIRMATIONS) {
      keep(blocks, `${origin} ${at}`, block.value, MAX_KEPT_BLOCKS);
    }
    return again(text, response);
  }

  async function raw(url: string, init: RequestInit | undefined): Promise<Response> {
    const kept = data.get(url);
    if (kept !== undefined) return new Response(kept.slice());
    const response = await fetch(url, init);
    if (!response.ok) return response;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length <= MAX_REPLAY_BYTES && dataBytes + bytes.length <= MAX_KEPT_DATA_BYTES) {
      data.set(url, bytes);
      dataBytes += bytes.length;
    }
    return new Response(bytes.slice(), { status: response.status, statusText: response.statusText, headers: response.headers });
  }

  return (day) => (url, init) => {
    const target = new URL(url);
    const ask = blockAsk(init);
    if (ask !== null && ask.min === null && ask.max === null) return tip(target.origin, day, url, init);
    if (ask !== null && ask.min !== null && ask.min === ask.max) return height(target.origin, day, ask.min, url, init);
    if (ask === null && (init?.method ?? 'GET') === 'GET' && RAW_PATH.test(target.pathname)) return raw(url, init);
    return fetch(url, init);
  };
}
