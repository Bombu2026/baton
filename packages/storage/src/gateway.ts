import { concatBytes, err, ok, type Result } from "@baton/engine";
import type { TagFilter } from "./deposit-tags";
import { pageRequest, parsePage, type HeightRange, type ListedItem } from "./graphql";
import type { Fetch } from "./types";

/** Read both, then take the union: one gateway alone could hide an item (archi §6, C5). */
export const DEFAULT_GATEWAYS: readonly string[] = Object.freeze(["https://turbo-gateway.com", "https://arweave.net"]);

/** 100 pages of 100: 10,000 items of one kind for one day on one gateway. Beyond that the listing is cut. */
export const MAX_PAGES = 100;

/**
 * Everything one gateway listed. `error` is null only when it listed to the end:
 * `network`, `http-<status>`, `bad-json`, `graphql-errors`, `bad-shape`, `stalled`, `too-many-pages`,
 * and through `readDay` the words of `dayHeights`: `behind`, `missing-block`.
 * Fixed words, so a report stays the same from one run to the next.
 */
export interface GatewayListing {
  readonly gateway: string;
  readonly items: readonly ListedItem[];
  readonly pages: number;
  readonly error: string | null;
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
 */
export async function listItems(gateway: string, tags: readonly TagFilter[], range: HeightRange, fetch: Fetch, maxPages = MAX_PAGES): Promise<GatewayListing> {
  const items: ListedItem[] = [];
  const seen = new Set<string>();
  let after: string | null = null;
  for (let pages = 0; ; ) {
    if (pages === maxPages) return { gateway, items, pages, error: "too-many-pages" };
    const body = await postGraphql(gateway, pageRequest(tags, after, range), fetch);
    const page = body.ok ? parsePage(body.value) : body;
    if (!page.ok) return { gateway, items, pages, error: page.error };
    pages += 1;
    const { cursor, hasNextPage } = page.value;
    if (cursor !== null && seen.has(cursor)) return { gateway, items, pages, error: "stalled" };
    items.push(...page.value.items.filter((item) => inRange(item, range)));
    if (!hasNextPage || page.value.items.some((item) => pastRange(item, range))) return { gateway, items, pages, error: null };
    if (cursor === null) return { gateway, items, pages, error: "stalled" };
    seen.add(cursor);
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
