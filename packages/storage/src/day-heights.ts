import { err, ok, type Result } from "@baton/engine";
import { postGraphql } from "./gateway";
import { blockRequest, parseBlock, type BlockRef, type HeightRange } from "./graphql";
import { SECONDS_PER_DAY } from "./item-checks";
import type { Fetch } from "./types";

type BlockRead = Result<BlockRef, string>;

// `missing-block`: the gateway has no block at a height below its own tip.
async function readBlock(gateway: string, height: number | null, fetch: Fetch): Promise<BlockRead> {
  const body = await postGraphql(gateway, blockRequest(height), fetch);
  const block = body.ok ? parseBlock(body.value) : body;
  if (!block.ok) return block;
  return block.value === null ? err("missing-block") : ok(block.value);
}

// The lowest height in [lo, hi] whose block is dated from `time` on; `hi` must be one. Assumes timestamps never go down.
async function firstFrom(gateway: string, time: number, lo: number, hi: number, fetch: Fetch): Promise<Result<number, string>> {
  let [low, high] = [lo, hi];
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const block = await readBlock(gateway, mid, fetch);
    if (!block.ok) return block;
    if (block.value.timestamp >= time) high = mid;
    else low = mid + 1;
  }
  return ok(low);
}

/**
 * The heights of the blocks dated in [day 00:00, next day 00:00) UTC on one gateway, null when there is none.
 * Fails with `behind` while the gateway's last block is dated before the cutoff: it has not seen the whole day.
 * Other errors: `network`, `http-<status>`, `bad-json`, `graphql-errors`, `bad-shape`, `missing-block`.
 */
export async function dayHeights(gateway: string, day: number, fetch: Fetch): Promise<Result<HeightRange | null, string>> {
  const start = day * SECONDS_PER_DAY;
  const cutoff = start + SECONDS_PER_DAY;
  const tip = await readBlock(gateway, null, fetch);
  if (!tip.ok) return tip;
  if (tip.value.timestamp < cutoff) return err("behind");
  const min = await firstFrom(gateway, start, 0, tip.value.height, fetch);
  if (!min.ok) return min;
  const after = await firstFrom(gateway, cutoff, min.value, tip.value.height, fetch);
  if (!after.ok) return after;
  return after.value === min.value ? ok(null) : ok({ min: min.value, max: after.value - 1 });
}
