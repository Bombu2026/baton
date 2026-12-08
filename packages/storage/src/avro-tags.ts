import { concatBytes, utf8 } from "@baton/engine";

export interface Tag {
  readonly name: string;
  readonly value: string;
}

// ANS-104 section 2.1, plus the 4096-byte cap on the serialized region that arbundles enforces.
export const MAX_TAGS = 128;
export const MAX_TAG_NAME_BYTES = 1024;
export const MAX_TAG_VALUE_BYTES = 3072;
export const MAX_TAG_BYTES = 4096;

export type TagProblem = "too-many-tags" | "empty-name" | "empty-value" | "name-too-long" | "value-too-long" | "too-many-tag-bytes";

const VARINT_LOW_BITS = 0x7f;
const VARINT_CONTINUE = 0x80;
const VARINT_BASE = 128;

// Avro long: zigzag (2n for n >= 0), then 7 bits per byte, low bits first.
function varint(n: number): number[] {
  const out: number[] = [];
  let m = 2 * n;
  while (m >= VARINT_BASE) {
    out.push((m & VARINT_LOW_BITS) | VARINT_CONTINUE);
    m = Math.floor(m / VARINT_BASE);
  }
  out.push(m);
  return out;
}

const lengthPrefixed = (bytes: Uint8Array): Uint8Array => concatBytes(Uint8Array.from(varint(bytes.length)), bytes);

/** The tag region of a data item: one Avro array block, then the zero-count terminator. No tags: no bytes. */
export function encodeTags(tags: readonly Tag[]): Uint8Array {
  if (tags.length === 0) return new Uint8Array(0);
  const items = tags.flatMap((tag) => [lengthPrefixed(utf8(tag.name)), lengthPrefixed(utf8(tag.value))]);
  return concatBytes(Uint8Array.from(varint(tags.length)), ...items, Uint8Array.from(varint(0)));
}

/** The first ANS-104 rule the tags break, or null when they are valid. */
export function tagProblem(tags: readonly Tag[]): TagProblem | null {
  if (tags.length > MAX_TAGS) return "too-many-tags";
  for (const { name, value } of tags) {
    if (name.length === 0) return "empty-name";
    if (value.length === 0) return "empty-value";
    if (utf8(name).length > MAX_TAG_NAME_BYTES) return "name-too-long";
    if (utf8(value).length > MAX_TAG_VALUE_BYTES) return "value-too-long";
  }
  return encodeTags(tags).length > MAX_TAG_BYTES ? "too-many-tag-bytes" : null;
}
