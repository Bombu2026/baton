import { base64UrlEncode } from "@baton/engine";
import type { Tag } from "../src/avro-tags";
import type { SignedItem } from "../src/data-item";
import type { BlockRef } from "../src/graphql";
import type { Fetch } from "../src/types";
import { SECONDS_PER_DAY, START } from "./day-fixtures";

/** One item as a gateway shows it. Every field can lie: that is what the adversarial tests need. */
export interface Hosted {
  readonly id: string;
  readonly signature: string;
  readonly owner: string;
  readonly tags: readonly Tag[];
  readonly size: number;
  /** What `/raw/{id}` serves; null answers 404. */
  readonly data: Uint8Array | null;
  readonly block: BlockRef | null;
  readonly anchor?: string | null;
  readonly recipient?: string;
}

/** The blocks a gateway knows: heights 0 to `tip`, each with its timestamp. */
export interface FakeChain {
  readonly tip: number;
  readonly timestampOf: (height: number) => number;
}

const BLOCK_SECONDS = 120;

/** Heights `first` to `last` are the blocks of the test day; the ones before belong to the day before, the ones after to the next. */
export function chainOf(first: number, last: number, tip = last + 100): FakeChain {
  const span = Math.max(1, last - first);
  const timestampOf = (h: number): number => {
    if (h < first) return START - BLOCK_SECONDS * (first - h);
    if (h <= last) return START + Math.floor(((h - first) * (SECONDS_PER_DAY - 1)) / span);
    return START + SECONDS_PER_DAY + BLOCK_SECONDS * (h - last - 1);
  };
  return { tip, timestampOf };
}

/** Every height from 1 to 999,999 is in the test day, so items keep the heights tests give them. */
export const DEFAULT_CHAIN: FakeChain = chainOf(1, 999_999, 1_000_000);

/** The block an item sits in on `chain`. */
export const blockOn = (chain: FakeChain, height: number): BlockRef => ({ height, timestamp: chain.timestampOf(height) });

export interface GatewayBehaviour {
  readonly pageSize?: number;
  /** Answers every GraphQL request with this status and no data. */
  readonly graphqlStatus?: number;
  /** Throws on every request, like a host that does not answer. */
  readonly down?: boolean;
  /** Lists every item whatever the tag and block filters, like a gateway that lies or a broken index. */
  readonly ignoreFilter?: boolean;
  /** Defaults to `DEFAULT_CHAIN`. */
  readonly chain?: FakeChain;
  /** Ids GraphQL leaves out though `/raw` serves them, like a gateway that skipped a bundle. */
  readonly unlisted?: readonly string[];
  /** Rewrites each GraphQL node it serves, like a gateway whose format drifted. */
  readonly drift?: (node: GraphqlNode) => GraphqlNode;
}

export type GraphqlNode = Readonly<Record<string, unknown>>;

export interface FakeGateway {
  readonly origin: string;
  readonly hosted: readonly Hosted[];
  readonly behaviour: GatewayBehaviour;
}

export interface FakeNetwork {
  readonly fetch: Fetch;
  /** "METHOD url" of every request, in order. */
  readonly requests: string[];
}

const PAGE_SIZE = 100;

export function hostedOf(item: SignedItem, block: BlockRef | null): Hosted {
  return {
    id: item.id,
    signature: base64UrlEncode(item.signature),
    owner: base64UrlEncode(item.owner),
    tags: item.tags,
    size: item.data.length,
    data: item.data,
    block,
  };
}

export const gateway = (origin: string, hosted: readonly Hosted[], behaviour: GatewayBehaviour = {}): FakeGateway => ({ origin, hosted, behaviour });

interface HeightFilter {
  readonly min: number;
  readonly max: number;
}

interface GraphqlBody {
  readonly query: string;
  readonly variables: {
    readonly tags?: readonly { readonly name: string; readonly values: readonly string[] }[];
    readonly after?: string | null;
    readonly block?: HeightFilter | null;
    readonly min?: number | null;
    readonly max?: number | null;
  };
}

const matches = (item: Hosted, filters: GraphqlBody["variables"]["tags"] = []): boolean =>
  filters.every((f) => item.tags.some((t) => t.name === f.name && f.values.includes(t.value)));

// A block filter leaves out pending items, as turbo-gateway.com does when given both bounds.
const inBlocks = (item: Hosted, block: HeightFilter | null | undefined): boolean =>
  block == null || (item.block !== null && item.block.height >= block.min && item.block.height <= block.max);

// `blocks(first: 1, height: {min, max})`: the highest block of the range, HEIGHT_DESC being the default.
function blocks(chain: FakeChain, vars: GraphqlBody["variables"]): Response {
  const top = Math.min(vars.max ?? chain.tip, chain.tip);
  const edges = top >= (vars.min ?? 0) ? [{ node: { height: top, timestamp: chain.timestampOf(top) } }] : [];
  return Response.json({ data: { blocks: { edges } } });
}

// HEIGHT_ASC with pending items last; the id breaks ties so the page order is stable.
const byHeight = (a: Hosted, b: Hosted): number =>
  (a.block?.height ?? Number.MAX_SAFE_INTEGER) - (b.block?.height ?? Number.MAX_SAFE_INTEGER) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function node(item: Hosted): GraphqlNode {
  return {
    id: item.id,
    signature: item.signature,
    owner: { address: "an-address-nobody-should-read", key: item.owner },
    recipient: item.recipient ?? "",
    anchor: item.anchor === undefined ? "" : item.anchor,
    data: { size: String(item.size) },
    tags: item.tags,
    block: item.block,
  };
}

function graphql(gw: FakeGateway, body: GraphqlBody): Response {
  if (gw.behaviour.graphqlStatus !== undefined) return new Response("{}", { status: gw.behaviour.graphqlStatus });
  if (/\bblocks\(/.test(body.query)) return blocks(gw.behaviour.chain ?? DEFAULT_CHAIN, body.variables);
  const size = gw.behaviour.pageSize ?? PAGE_SIZE;
  const hidden = new Set(gw.behaviour.unlisted ?? []);
  const kept = (item: Hosted): boolean =>
    !hidden.has(item.id) && (gw.behaviour.ignoreFilter === true || (matches(item, body.variables.tags) && inBlocks(item, body.variables.block)));
  const all = gw.hosted.filter(kept).sort(byHeight);
  const start = body.variables.after == null ? 0 : Number(body.variables.after) + 1;
  const page = all.slice(start, start + size);
  const drift = gw.behaviour.drift ?? ((n: GraphqlNode): GraphqlNode => n);
  const edges = page.map((item, i) => ({ cursor: String(start + i), node: drift(node(item)) }));
  return Response.json({ data: { transactions: { pageInfo: { hasNextPage: start + size < all.length }, edges } } });
}

function raw(gw: FakeGateway, id: string): Response {
  const item = gw.hosted.find((h) => h.id === id);
  return item?.data == null ? new Response("not found", { status: 404 }) : new Response(new Uint8Array(item.data), { status: 200 });
}

/** A fetch that only knows the given gateways: GraphQL on POST /graphql, data on GET /raw/{id}. */
export function fakeNetwork(...gateways: readonly FakeGateway[]): FakeNetwork {
  const requests: string[] = [];
  const fetch: Fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    requests.push(`${method} ${url}`);
    const { origin, pathname } = new URL(url);
    const gw = gateways.find((g) => g.origin === origin);
    if (gw === undefined || gw.behaviour.down === true) throw new TypeError("fetch failed");
    if (method === "POST" && pathname === "/graphql") return graphql(gw, JSON.parse(String(init?.body)) as GraphqlBody);
    if (method === "GET" && pathname.startsWith("/raw/")) return raw(gw, pathname.slice("/raw/".length));
    return new Response("not found", { status: 404 });
  };
  return { fetch, requests };
}
