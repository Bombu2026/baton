import { addressFromBase58, base64Decode, bytesEqual } from "@baton/chain";
import { err, ok, type Result } from "@baton/engine";

// Compares the test mint created on the local validator to the dump of the real mint, both in
// the format of `solana account --output json`. Three fields must differ and are masked: the
// supply, and the "mint" field of each metadata extension, which points at the account itself.

export type AccountDump = {
  readonly pubkey: string;
  readonly owner: string;
  readonly executable: boolean;
  readonly space: number;
  readonly data: Uint8Array;
};
export type ByteRange = { readonly start: number; readonly end: number; readonly field: string };
export type MintComparison = {
  readonly equal: boolean;
  readonly size: number;
  readonly masked: readonly ByteRange[];
  readonly diffs: readonly number[];
  readonly problems: readonly string[];
};

const SUPPLY: ByteRange = { start: 36, end: 44, field: "supply" };
const TLV_START = 166;
const TLV_HEADER = 4;
const KEY_BYTES = 32;
const METADATA_POINTER = 18;
const TOKEN_METADATA = 19;
const SELF_FIELDS: ReadonlyMap<number, string> = new Map([
  [METADATA_POINTER, "metadata-pointer address"],
  [TOKEN_METADATA, "token-metadata mint"],
]);

type Json = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

export function parseAccountDump(text: string): Result<AccountDump, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return err("not JSON");
  }
  if (!isRecord(parsed) || typeof parsed.pubkey !== "string" || !isRecord(parsed.account)) return err("expected { pubkey, account }");
  const { data, owner, executable, space } = parsed.account;
  if (!Array.isArray(data) || data[1] !== "base64" || typeof data[0] !== "string") return err("account.data must be [text, \"base64\"]");
  if (typeof owner !== "string" || typeof executable !== "boolean" || typeof space !== "number") return err("account needs owner, executable and space");
  const bytes = base64Decode(data[0]);
  if (!bytes.ok) return err("account.data is not base64");
  return ok({ pubkey: parsed.pubkey, owner, executable, space, data: bytes.value });
}

// The supply, then the second key of the MetadataPointer (18) and TokenMetadata (19) values.
export function mintMasks(data: Uint8Array): Result<readonly ByteRange[], string> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const masks: ByteRange[] = [SUPPLY];
  let offset = TLV_START;
  while (offset + TLV_HEADER <= data.length) {
    const type = view.getUint16(offset, true);
    const length = view.getUint16(offset + 2, true);
    if (type === 0) break;
    const field = SELF_FIELDS.get(type);
    const start = offset + TLV_HEADER + KEY_BYTES;
    if (field !== undefined) masks.push({ start, end: start + KEY_BYTES, field });
    offset += TLV_HEADER + length;
  }
  if (offset > data.length) return err("an extension runs past the end of the data");
  return masks.length === 1 + SELF_FIELDS.size ? ok(masks) : err("the metadata-pointer or token-metadata extension is missing");
}

const inside = (index: number, masks: readonly ByteRange[]): boolean => masks.some((m) => index >= m.start && index < m.end);

function selfProblems(label: string, dump: AccountDump, masks: readonly ByteRange[]): string[] {
  const self = addressFromBase58(dump.pubkey);
  return masks
    .filter((m) => m !== SUPPLY && !bytesEqual(dump.data.slice(m.start, m.end), self))
    .map((m) => `${label}: ${m.field} is not the account itself`);
}

export function compareMints(real: AccountDump, copy: AccountDump): MintComparison {
  const realMasks = mintMasks(real.data);
  const copyMasks = mintMasks(copy.data);
  const problems: string[] = [];
  if (!realMasks.ok) problems.push(`real: ${realMasks.error}`);
  if (!copyMasks.ok) problems.push(`copy: ${copyMasks.error}`);
  if (real.owner !== copy.owner) problems.push("owner differs");
  if (real.executable !== copy.executable) problems.push("executable differs");
  if (real.data.length !== copy.data.length || real.space !== copy.space) problems.push(`size differs: ${real.data.length} and ${copy.data.length}`);
  const masks = realMasks.ok ? realMasks.value : [];
  if (realMasks.ok) problems.push(...selfProblems("real", real, realMasks.value));
  if (copyMasks.ok) problems.push(...selfProblems("copy", copy, copyMasks.value));
  const size = Math.min(real.data.length, copy.data.length);
  const diffs = Array.from({ length: size }, (_, i) => i).filter((i) => !inside(i, masks) && real.data[i] !== copy.data[i]);
  return { equal: problems.length === 0 && diffs.length === 0, size: copy.data.length, masked: masks, diffs, problems };
}
