import { concatBytes, utf8 } from "@baton/engine";

/** A byte string, or a list of chunks: the shape Arweave's deep hash walks. */
export type DeepHashChunk = Uint8Array | readonly DeepHashChunk[];

export type DigestCrypto = Pick<SubtleCrypto, "digest">;

const sha384 = async (subtle: DigestCrypto, data: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(await subtle.digest("SHA-384", new Uint8Array(data)));

/**
 * Arweave 2.0 deep hash, as arweave-js defines it:
 * blob b -> SHA384(SHA384("blob" + len(b)) || SHA384(b));
 * list L -> acc = SHA384("list" + len(L)), then acc = SHA384(acc || deepHash(c)) for each child c.
 */
export async function deepHash(chunk: DeepHashChunk, subtle: DigestCrypto): Promise<Uint8Array> {
  if (chunk instanceof Uint8Array) {
    const tag = await sha384(subtle, utf8(`blob${chunk.length}`));
    return sha384(subtle, concatBytes(tag, await sha384(subtle, chunk)));
  }
  let acc = await sha384(subtle, utf8(`list${chunk.length}`));
  for (const child of chunk) acc = await sha384(subtle, concatBytes(acc, await deepHash(child, subtle)));
  return acc;
}
