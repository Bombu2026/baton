import { concatBytes, err, ok, type Result } from "@baton/engine";
import type { TagFilter } from "./deposit-tags";
import { pageRequest, parsePage, type HeightRange, type ListedItem } from "./graphql";
import type { Fetch } from "./types";

/** Read both, then take the union: one gateway alone could hide an item (archi §6, C5). */
export const DEFAULT_GATEWAYS: readonly string[] = Object.freeze(["https://turbo-gateway.com", "https://arweave.net"]);

/**
 * 10,000 distinct ids of one kind in the blocks of one day, on one gateway, saturate the day: nobody
 * is paid on it (V1). Anyone counts the same ids, so the verdict does not depend on who reads.
 */
export const SATURATION_ITEMS = 10_000;

/** Only a guard: a gateway that repeats itself or lists outside the range still ends. Beyond it the listing is cut. */
export const MAX_PAGES = 200;

/**
 * Everything one gateway listed. `error` is null when it listed to the end or up to the saturation:
 * `network`, `http-<status>`, `bad-json`, `graphql-errors`, `bad-shape`, `stalled`, `too-many-pages`,
 * and through `readDay` the words of `dayHeights`: `behind`, `missing-block`.
 * Fixed words, so a report stays the same from one run to the next.
 */
export interface GatewayListing {
  readonly gateway: string;
  readonly items: readonly ListedItem[];
  readonly pages: number;
  readonly error: string | null;
  /** True once `SATURATION_ITEMS` distinct ids were listed in the range: the listing stops there. */
  readonly saturated: boolean;
  /** Nodes the pages carried but `parsePage` could not read. */
  readonly malformed: number;
  /** Their ids, for each one whose id reads. */
  readonly malformedIds: readonly string[];
}

/** POST one GraphQL body. Errors: `network`, `http-<status>`, `bad-json`. */
export async function postGraphql(gateway: string, body: string, fetch: Fetch): Promise<Result<unknown, string>> {
  let response: Response;
  try {
    response = await fetch(`${gateway}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body });
  } catch {
    return err("network");
  }
  if (!response.ok) return err(`http-${response.status}`);
  try {
    return ok(await response.json());
  } catch {
    return err("bad-json");
  }
}

const inRange = (item: ListedItem, range: HeightRange): boolean => item.block !== null && item.block.height >= range.min && item.block.height <= range.max;
const pastRange = (item: ListedItem, range: HeightRange): boolean => item.block !== null && item.block.height > range.max;

/**
 * Lists every item matching `tags` in the blocks of `range` on one gateway, page by page, in height order.
 * What a gateway sends outside the range is dropped, and a block past it ends the listing: in height order, all that follows is later.
 * It stops as soon as `SATURATION_ITEMS` distinct ids of the range are listed, before any other verdict.
 */
export async function listItems(gateway: string, tags: readonly TagFilter[], range: HeightRange, fetch: Fetch, maxPages = MAX_PAGES): Promise<GatewayListing> {
  const items: ListedItem[] = [];
  const ids = new Set<string>();
  const cursors = new Set<string>();
  const malformedIds: string[] = [];
  let malformed = 0;
  let after: string | null = null;
  const listing = (pages: number, error: string | null): GatewayListing => ({ gateway, items, pages, error, saturated: ids.size >= SATURATION_ITEMS, malformed, malformedIds });
  for (let pages = 0; ; ) {
    if (pages === maxPages) return listing(pages, "too-many-pages");
    const body = await postGraphql(gateway, pageRequest(tags, after, range), fetch);
    const page = body.ok ? parsePage(body.value) : body;
    if (!page.ok) return listing(pages, page.error);
    pages += 1;
    malformed += page.value.malformed;
    malformedIds.push(...page.value.malformedIds);
    const { cursor, hasNextPage } = page.value;
    if (cursor !== null && cursors.has(cursor)) return listing(pages, "stalled");
    const kept = page.value.items.filter((item) => inRange(item, range));
    items.push(...kept);
    for (const item of kept) ids.add(item.id);
    if (ids.size >= SATURATION_ITEMS) return listing(pages, null);
    if (!hasNextPage || page.value.items.some((item) => pastRange(item, range))) return listing(pages, null);
    if (cursor === null) return listing(pages, "stalled");
    cursors.add(cursor);
    after = cursor;
  }
}

// Reads at most `maxBytes`, so a gateway cannot make the verifier download a giant body.
async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  if (response.body === null) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length > maxBytes ? null : bytes;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return concatBytes(...chunks);
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

/** GET `/raw/{id}`: the data alone, without manifest resolution. Errors: `network`, `http-<status>`, `too-large`. */
export async function fetchItemData(gateway: string, id: string, maxBytes: number, fetch: Fetch): Promise<Result<Uint8Array, string>> {
  try {
    const response = await fetch(`${gateway}/raw/${id}`);
    if (!response.ok) return err(`http-${response.status}`);
    const bytes = await readCapped(response, maxBytes);
    return bytes === null ? err("too-large") : ok(bytes);
  } catch {
    return err("network");
  }
}
