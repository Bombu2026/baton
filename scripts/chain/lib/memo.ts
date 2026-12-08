import { ABI_INSTRUCTIONS } from "@baton/chain";
import { utf8 } from "@baton/engine";

// The memo `pay` writes on chain: day, id of the verifier list and its digest. About 140 bytes,
// under the 256 of abi.json. `list` is the base64url SHA-256 of the verifier output file, the
// length of an Arweave id; `digest` is the verifier's own digest of the ranking.
const PREFIX = "baton/pay/v1";
const LIST_ID = /^[A-Za-z0-9_-]{43}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const MEMO = /^baton\/pay\/v1 day=(\d{1,20}) list=([A-Za-z0-9_-]{43}) digest=([0-9a-f]{64})$/;

const memoField = ABI_INSTRUCTIONS.find((ix) => ix.name === "pay")?.data.fields.find((f) => f.name === "memo");
if (memoField?.maxSize === undefined) throw new Error("abi.json: pay has no memo size");
export const MAX_MEMO_BYTES: number = memoField.maxSize;

export type PayMemo = { readonly day: bigint; readonly listId: string; readonly digest: string };

export function payMemo(day: bigint, listId: string, digest: string): string {
  if (!LIST_ID.test(listId)) throw new RangeError("payMemo: the list id is 43 base64url characters");
  if (!DIGEST.test(digest)) throw new RangeError("payMemo: the digest is 64 lowercase hex characters");
  const memo = `${PREFIX} day=${day} list=${listId} digest=${digest}`;
  if (utf8(memo).length > MAX_MEMO_BYTES) throw new RangeError(`payMemo: over ${MAX_MEMO_BYTES} bytes`);
  return memo;
}

export function parsePayMemo(text: string): PayMemo | null {
  const match = MEMO.exec(text);
  if (match === null) return null;
  return { day: BigInt(match[1]!), listId: match[2]!, digest: match[3]! };
}
