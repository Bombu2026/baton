import { err, ok, type Result } from "@baton/engine";
import type { Tag } from "./avro-tags";
import type { TagFilter } from "./deposit-tags";

/** arweave.net caps a GraphQL page at 100 items (`storage.md`, fact 12). */
export const PAGE_SIZE = 100;

// Only `owner { key }`: the owner address differs between gateways for the same item and is never read.
// With both bounds, turbo-gateway.com leaves pending items out (observed 2026-12-08).
export const DAY_QUERY =
  "query BatonDay($tags: [TagFilter!], $after: String, $block: BlockFilter) { transactions(first: 100, after: $after, sort: HEIGHT_ASC, tags: $tags, block: $block) " +
  "{ pageInfo { hasNextPage } edges { cursor node { id signature owner { key } recipient anchor data { size } tags { name value } block { height timestamp } } } } }";

/** HEIGHT_DESC is the default order: with no bounds the answer is the tip. */
export const BLOCK_QUERY = "query BatonBlock($min: Int, $max: Int) { blocks(first: 1, height: {min: $min, max: $max}) { edges { node { height timestamp } } } }";

export interface BlockRef {
  readonly height: number;
  /** Seconds since the epoch, as the gateway reports the block. */
  readonly timestamp: number;
}

/** Block heights, both ends included. */
export interface HeightRange {
  readonly min: number;
  readonly max: number;
}

/** One item as a gateway lists it. Nothing here is trusted until the signature is checked against the data. */
export interface ListedItem {
  readonly id: string;
  /** base64url, as listed. */
  readonly signature: string;
  /** base64url public key: `owner.key`. */
  readonly owner: string;
  readonly recipient: string;
  /** "" when absent; turbo-gateway.com says null, arweave.net says "". */
  readonly anchor: string;
  readonly tags: readonly Tag[];
  /** Declared data size in bytes. */
  readonly size: number;
  /** Null while the item is not in a block yet. */
  readonly block: BlockRef | null;
}

export interface Page {
  readonly items: readonly ListedItem[];
  /** The cursor of the last edge, or null for an empty page. */
  readonly cursor: string | null;
  readonly hasNextPage: boolean;
  /** Nodes set aside because a field is missing or of the wrong type. One odd node never sinks the page. */
  readonly malformed: number;
  /** The ids of those nodes, for each one whose id still reads. `readDay` needs another gateway to read them. */
  readonly malformedIds: readonly string[];
}

export type PageProblem = "graphql-errors" | "bad-shape";

const ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;
const SIZE_PATTERN = /^[0-9]{1,15}$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isBase64Url = (value: unknown): value is string => typeof value === "string" && BASE64URL_PATTERN.test(value);

export function pageRequest(tags: readonly TagFilter[], after: string | null, block: HeightRange): string {
  return JSON.stringify({ query: DAY_QUERY, variables: { tags, after, block: { min: block.min, max: block.max } } });
}

/** The block at `height`, or the tip when `height` is null. */
export function blockRequest(height: number | null): string {
  return JSON.stringify({ query: BLOCK_QUERY, variables: { min: height, max: height } });
}

function sizeOf(value: unknown): number | null {
  if (isCount(value)) return value;
  return typeof value === "string" && SIZE_PATTERN.test(value) ? Number(value) : null;
}

function blockOf(value: unknown): BlockRef | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || !isCount(value.height) || !isCount(value.timestamp)) return undefined;
  return { height: value.height, timestamp: value.timestamp };
}

function tagsOf(value: unknown): Tag[] | null {
  if (!Array.isArray(value)) return null;
  const tags = value.filter((t: unknown): t is Tag => isObject(t) && typeof t.name === "string" && typeof t.value === "string");
  return tags.length === value.length ? tags.map((t) => ({ name: t.name, value: t.value })) : null;
}

const idOf = (node: unknown): string | null => (isObject(node) && typeof node.id === "string" && ID_PATTERN.test(node.id) ? node.id : null);

// Null when any field is missing or of the wrong type.
function itemOf(node: unknown): ListedItem | null {
  const id = idOf(node);
  if (!isObject(node) || id === null) return null;
  const owner = isObject(node.owner) ? node.owner.key : undefined;
  const size = isObject(node.data) ? sizeOf(node.data.size) : null;
  const tags = tagsOf(node.tags);
  const block = blockOf(node.block);
  const anchor = node.anchor === null ? "" : node.anchor;
  if (!isBase64Url(node.signature) || !isBase64Url(owner) || typeof node.recipient !== "string" || typeof anchor !== "string") return null;
  if (size === null || tags === null || block === undefined) return null;
  return { id, signature: node.signature, owner, recipient: node.recipient, anchor, tags, size, block };
}

const hasErrors = (value: unknown): boolean => isObject(value) && Array.isArray(value.errors) && value.errors.length > 0;

/** Strict reading of a `BLOCK_QUERY` answer: the block, or null when there is none. */
export function parseBlock(value: unknown): Result<BlockRef | null, PageProblem> {
  if (hasErrors(value)) return err("graphql-errors");
  const blocks = isObject(value) && isObject(value.data) ? value.data.blocks : undefined;
  if (!isObject(blocks) || !Array.isArray(blocks.edges) || blocks.edges.length > 1) return err("bad-shape");
  const [edge] = blocks.edges as unknown[];
  if (edge === undefined) return ok(null);
  const block = isObject(edge) ? blockOf(edge.node) : undefined;
  return block === undefined || block === null ? err("bad-shape") : ok(block);
}

/**
 * Reading of one page of `DAY_QUERY`. The page must be one the listing can follow: `bad-shape` otherwise.
 * A node it cannot read is left out, counted in `malformed` with its id when that reads, and its cursor still followed.
 */
export function parsePage(value: unknown): Result<Page, PageProblem> {
  if (hasErrors(value)) return err("graphql-errors");
  const transactions = isObject(value) && isObject(value.data) ? value.data.transactions : undefined;
  if (!isObject(transactions) || !Array.isArray(transactions.edges) || !isObject(transactions.pageInfo)) return err("bad-shape");
  const { hasNextPage } = transactions.pageInfo;
  if (typeof hasNextPage !== "boolean") return err("bad-shape");
  const items: ListedItem[] = [];
  let cursor: string | null = null;
  const malformedIds: string[] = [];
  let malformed = 0;
  for (const edge of transactions.edges) {
    if (!isObject(edge) || typeof edge.cursor !== "string") return err("bad-shape");
    const item = itemOf(edge.node);
    const id = item === null ? idOf(edge.node) : null;
    if (item !== null) items.push(item);
    else malformed += 1;
    if (id !== null) malformedIds.push(id);
    cursor = edge.cursor;
  }
  return ok({ items, cursor, hasNextPage, malformed, malformedIds });
}
