import { parseLink, parsePubkey, parseReplay, type Result } from "@baton/engine";
import { defaultSubtle, ed25519Ready, type ItemCrypto } from "./data-item";
import { dayHeights } from "./day-heights";
import { dayFilter, type DepositLabel, type TagFilter } from "./deposit-tags";
import { DEFAULT_GATEWAYS, fetchItemData, listItems, MAX_PAGES, type GatewayListing } from "./gateway";
import type { BlockRef, HeightRange, ListedItem } from "./graphql";
import { checkData, checkListing, checkWindow, pass, reject, type Check, type Copy, type DayScope, type ItemRejectReason, type Listed } from "./item-checks";
import { POW_BITS } from "./pow";
import { DEPOSIT_KINDS, type DepositKind, type Fetch, type Network } from "./types";

export interface ReadDayOptions {
  readonly day: number;
  readonly network: Network;
  readonly fetch: Fetch;
  /**
   * Defaults to `DEFAULT_GATEWAYS`. Read in the order of their origins, whatever the order given, so the
   * answer never depends on it. An item's data is asked of each in turn until one serves the signed bytes.
   */
  readonly gateways?: readonly string[];
  /** Defaults to `POW_BITS`. Lower only in tests. */
  readonly powBits?: number;
  readonly maxPages?: number;
  readonly subtle?: ItemCrypto;
}

/** Shaped like the verifier's `StoredReplay` and `StoredLink`: the text as deposited, its id and its block height. */
export interface SourcedReplay {
  readonly id: string;
  readonly height: number;
  readonly replay: string;
}

export interface SourcedLink {
  readonly id: string;
  readonly height: number;
  readonly link: string;
}

export interface ItemRejection {
  readonly id: string;
  readonly kind: DepositKind;
  readonly reason: ItemRejectReason;
  readonly detail: string;
}

/**
 * Gateways that do not tell the same story about an item. An item counts when one gateway places it in the day.
 * `listed` or `block` on an accepted item means its place rests on one gateway: the caller that knows the
 * payable run decides whether that item could change it. `complete` does not, since a gateway that skips a
 * whole bundle (turbo-gateway.com does, observed 2026-12-08) would let anyone hold every day.
 */
export interface Disagreement {
  readonly id: string;
  readonly kind: DepositKind;
  readonly about: "listed" | "block" | "metadata";
  readonly detail: string;
}

export interface GatewayReport {
  readonly gateway: string;
  readonly kind: DepositKind;
  readonly items: number;
  readonly pages: number;
  readonly error: string | null;
  readonly saturated: boolean;
  readonly malformed: number;
}

export interface DaySource {
  readonly day: number;
  readonly network: Network;
  readonly replays: readonly SourcedReplay[];
  readonly links: readonly SourcedLink[];
  readonly rejected: readonly ItemRejection[];
  readonly disagreements: readonly Disagreement[];
  readonly gateways: readonly GatewayReport[];
  /**
   * True when one gateway listed `SATURATION_ITEMS` distinct ids of one kind in the blocks of the day.
   * Nothing is read then: no run, no link, and `complete` is false. Nobody is paid on that day.
   */
  readonly saturated: boolean;
  /**
   * False when the day is saturated, a gateway did not list the whole day, an item's data could not be read,
   * or a gateway listed a node no gateway could read: do not pay on it.
   */
  readonly complete: boolean;
}

interface Accepted {
  readonly id: string;
  readonly height: number;
  readonly text: string;
  readonly digest: string;
}

interface KindRead {
  readonly accepted: readonly Accepted[];
  readonly rejected: readonly ItemRejection[];
  readonly disagreements: readonly Disagreement[];
}

interface KindListings {
  readonly kind: DepositKind;
  readonly listings: readonly GatewayListing[];
}

interface Context {
  readonly fetch: Fetch;
  readonly subtle: ItemCrypto;
  /** In the order of their origins. */
  readonly gateways: readonly string[];
  readonly maxPages: number;
  /** The heights of the day on each gateway, as that gateway reports its blocks. */
  readonly heights: ReadonlyMap<string, Result<HeightRange | null, string>>;
}

// arweave.net served 83 /raw a second 32 at a time on 2026-12-08, 23 a second 8 at a time.
const CONCURRENCY = 32;
const UTF8_STRICT = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// At most CONCURRENCY calls at once; each one that ends lets the next start. Results in input order.
async function mapLimited<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i]!);
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return out;
}

const listingKey = (item: ListedItem): string => JSON.stringify([item.signature, item.owner, item.recipient, item.anchor, item.tags, item.size]);
const blockText = (block: BlockRef | null): string => (block === null ? "pending" : `${block.height}@${block.timestamp}`);

// Every copy of every id, in gateway order. A gateway repeating itself word for word counts once.
function unionCopies(listings: readonly GatewayListing[]): ReadonlyMap<string, readonly Copy[]> {
  const copies = new Map<string, Copy[]>();
  for (const { gateway, items } of listings) {
    for (const item of items) {
      const known = copies.get(item.id) ?? [];
      const same = known.some((c) => c.gateway === gateway && listingKey(c.item) === listingKey(item) && blockText(c.item.block) === blockText(item.block));
      if (!same) copies.set(item.id, [...known, { gateway, item }]);
    }
  }
  return copies;
}

function disagreementsOf(id: string, kind: DepositKind, copies: readonly Copy[], gateways: readonly string[], listedEverywhere: boolean): Disagreement[] {
  const out: Disagreement[] = [];
  const missing = gateways.filter((g) => !copies.some((c) => c.gateway === g));
  if (listedEverywhere && missing.length > 0) out.push({ id, kind, about: "listed", detail: `missing on ${missing.join(" ")}` });
  if (new Set(copies.map((c) => blockText(c.item.block))).size > 1) {
    out.push({ id, kind, about: "block", detail: copies.map((c) => `${c.gateway}=${blockText(c.item.block)}`).join(" ") });
  }
  if (new Set(copies.map((c) => listingKey(c.item))).size > 1) out.push({ id, kind, about: "metadata", detail: copies.map((c) => c.gateway).join(" ") });
  return out;
}

interface Verified {
  readonly height: number;
  readonly data: Uint8Array;
  readonly label: DepositLabel;
}

// The data of one listing, asked of the gateway that listed it, then of every other one:
// any of them may serve it, and the bytes are checked against the listing whoever serves them.
async function fetchChecked(candidate: Listed, ctx: Context): Promise<Check<Uint8Array>> {
  const { gateway, item } = candidate.copy;
  let first: Check<never> | null = null;
  for (const source of [gateway, ...ctx.gateways.filter((g) => g !== gateway)]) {
    const data = await fetchItemData(source, item.id, item.size, ctx.fetch);
    const verdict = data.ok ? await checkData(candidate, data.value, ctx.subtle) : reject(data.error === "too-large" ? "size-mismatch" : "unavailable", data.error);
    if (verdict.ok) return verdict;
    first ??= verdict;
  }
  return first ?? reject("unavailable");
}

// Cheap checks on every copy, the block on all of them, then the data of each distinct passing listing until one verifies.
async function judge(copies: readonly Copy[], scope: DayScope, ctx: Context): Promise<Check<Verified>> {
  const listed = copies.map((copy) => checkListing(copy, scope));
  const passing = listed.flatMap((check) => (check.ok ? [check.value] : []));
  const head = listed[0]!;
  if (passing.length === 0 && !head.ok) return head;
  const window = checkWindow(copies, scope.day);
  if (!window.ok) return window;
  const distinct = passing.filter((c, i) => passing.findIndex((d) => listingKey(d.copy.item) === listingKey(c.copy.item)) === i);
  let first: Check<never> | null = null;
  for (const candidate of distinct) {
    const verdict = await fetchChecked(candidate, ctx);
    if (verdict.ok) return pass({ height: window.value, data: verdict.value, label: candidate.label });
    first ??= verdict;
  }
  return first ?? reject("unavailable");
}

function readContent(kind: DepositKind, data: Uint8Array, label: DepositLabel): Check<string> {
  let text: string;
  try {
    text = UTF8_STRICT.decode(data);
  } catch {
    return reject("bad-encoding");
  }
  if (kind === "link") {
    const link = parseLink(text);
    if (!link.ok) return reject(`parse-${link.error.code}`, link.error.field);
    return link.value.day === label.day ? pass(text) : reject("tag-mismatch", "day");
  }
  const replay = parseReplay(text);
  if (!replay.ok) return reject(`parse-${replay.error.code}`, replay.error.field);
  if (replay.value.day !== label.day) return reject("tag-mismatch", "day");
  if (replay.value.game !== label.game) return reject("tag-mismatch", "game");
  const player = parsePubkey(replay.value.player);
  return player.ok ? pass(text) : reject("invalid-player", player.error);
}

// The same content under several ids: the oldest item stays, by height then id.
function dropDuplicates(accepted: readonly Accepted[], kind: DepositKind): { readonly kept: Accepted[]; readonly duplicates: ItemRejection[] } {
  const first = new Map<string, Accepted>();
  const duplicates: ItemRejection[] = [];
  for (const entry of [...accepted].sort((a, b) => a.height - b.height || compareText(a.id, b.id))) {
    const kept = first.get(entry.digest);
    if (kept === undefined) first.set(entry.digest, entry);
    else duplicates.push({ id: entry.id, kind, reason: "duplicate-content", detail: kept.id });
  }
  return { kept: [...first.values()], duplicates };
}

// Only the blocks of the day are asked for, so junk posted after the cutoff, in advance or still pending cannot fill the pages.
async function listDay(gateway: string, tags: readonly TagFilter[], ctx: Context): Promise<GatewayListing> {
  const heights = ctx.heights.get(gateway)!;
  const empty = { gateway, items: [], pages: 0, saturated: false, malformed: 0, malformedIds: [] };
  if (!heights.ok) return { ...empty, error: heights.error };
  if (heights.value === null) return { ...empty, error: null };
  return listItems(gateway, tags, heights.value, ctx.fetch, ctx.maxPages);
}

// An id some gateway listed in a node it could not read, and that no gateway listed in a node it could:
// nothing about it can be checked, so it is named and the day stays incomplete (STORAGE-VERIFIER-03).
function unreadableOf(kind: DepositKind, listings: readonly GatewayListing[], copies: ReadonlyMap<string, readonly Copy[]>): ItemRejection[] {
  const by = new Map<string, string[]>();
  for (const { gateway, malformedIds } of listings) {
    for (const id of new Set(malformedIds)) if (!copies.has(id)) by.set(id, [...(by.get(id) ?? []), gateway]);
  }
  return [...by].map(([id, gateways]) => ({ id, kind, reason: "unreadable", detail: gateways.join(" ") }));
}

// A node whose id itself does not read could be any item, the payable one included: no other listing can stand for it.
const hasUnidentified = (l: GatewayListing): boolean => l.malformed > l.malformedIds.length;

async function listKind(kind: DepositKind, scope: Omit<DayScope, "kind">, ctx: Context): Promise<KindListings> {
  const filter = dayFilter(scope.network, kind, scope.day);
  return { kind, listings: await Promise.all(ctx.gateways.map((g) => listDay(g, filter, ctx))) };
}

async function readKind({ kind, listings }: KindListings, scope: Omit<DayScope, "kind">, ctx: Context): Promise<KindRead> {
  const copies = unionCopies(listings);
  const ids = [...copies.keys()].sort(compareText);
  const listedEverywhere = listings.every((l) => l.error === null);
  const verdicts = await mapLimited(ids, (id) => judge(copies.get(id)!, { ...scope, kind }, ctx));
  const accepted: Accepted[] = [];
  const rejected: ItemRejection[] = [];
  ids.forEach((id, i) => {
    const verdict = verdicts[i]!;
    const content = verdict.ok ? readContent(kind, verdict.value.data, verdict.value.label) : verdict;
    if (!content.ok) rejected.push({ id, kind, reason: content.reason, detail: content.detail });
    else if (verdict.ok) accepted.push({ id, height: verdict.value.height, text: content.value, digest: verdict.value.label.digest });
  });
  const { kept, duplicates } = dropDuplicates(accepted, kind);
  return {
    accepted: kept.sort((a, b) => compareText(a.id, b.id)),
    rejected: [...unreadableOf(kind, listings, copies), ...rejected, ...duplicates],
    disagreements: ids.flatMap((id) => disagreementsOf(id, kind, copies.get(id)!, ctx.gateways, listedEverywhere)),
  };
}

const byIdThenKind = (a: { readonly id: string; readonly kind: string }, b: { readonly id: string; readonly kind: string }): number =>
  compareText(a.id, b.id) || compareText(a.kind, b.kind);

const reportOf = (kind: DepositKind, l: GatewayListing): GatewayReport => ({
  gateway: l.gateway,
  kind,
  items: l.items.length,
  pages: l.pages,
  error: l.error,
  saturated: l.saturated,
  malformed: l.malformed,
});

/**
 * The runs and links of one day, read from every gateway, checked without trusting any of them,
 * in an order that depends on nothing but the items. Feed `replays` to `rankDay` and `links` to `resolveLinks`.
 * Every kind is listed on every gateway first: one saturated listing stops the day before any download.
 */
export async function readDay(opts: ReadDayOptions): Promise<DaySource> {
  const subtle = opts.subtle ?? defaultSubtle();
  if (!(await ed25519Ready(subtle))) throw new Error("readDay: this Web Crypto cannot verify Ed25519, so no item can be checked");
  const gatewayList = [...new Set(opts.gateways ?? DEFAULT_GATEWAYS)].sort(compareText);
  const heights = await Promise.all(gatewayList.map(async (g) => [g, await dayHeights(g, opts.day, opts.fetch)] as const));
  const ctx: Context = {
    fetch: opts.fetch,
    subtle,
    gateways: gatewayList,
    maxPages: opts.maxPages ?? MAX_PAGES,
    heights: new Map(heights),
  };
  const scope = { day: opts.day, network: opts.network, powBits: opts.powBits ?? POW_BITS };
  const listed = await Promise.all(DEPOSIT_KINDS.map((kind) => listKind(kind, scope, ctx)));
  const gateways = listed.flatMap(({ kind, listings }) => listings.map((l) => reportOf(kind, l)));
  if (gateways.some((g) => g.saturated)) {
    return { day: opts.day, network: opts.network, replays: [], links: [], rejected: [], disagreements: [], gateways, saturated: true, complete: false };
  }
  const reads: KindRead[] = [];
  for (const kindListings of listed) reads.push(await readKind(kindListings, scope, ctx));
  const [replays, links] = reads as [KindRead, KindRead];
  const rejected = reads.flatMap((r) => r.rejected).sort(byIdThenKind);
  return {
    day: opts.day,
    network: opts.network,
    replays: replays.accepted.map((a) => ({ id: a.id, height: a.height, replay: a.text })),
    links: links.accepted.map((a) => ({ id: a.id, height: a.height, link: a.text })),
    rejected,
    disagreements: reads.flatMap((r) => r.disagreements).sort(byIdThenKind),
    gateways,
    saturated: false,
    complete:
      gateways.every((g) => g.error === null) &&
      !listed.some(({ listings }) => listings.some(hasUnidentified)) &&
      !rejected.some((r) => r.reason === "unavailable" || r.reason === "unreadable"),
  };
}
