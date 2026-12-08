import { describe, expect, test } from "bun:test";
import { base58Decode, fromHex, isOnCurve, sha256, toHex, utf8 } from "@baton/engine";
import { encodeTags, tagProblem, type Tag } from "../src/avro-tags";
import { ed25519Ready, itemIdOf, signDataItem, verifyItemSignature, type Ed25519Signer } from "../src/data-item";
import vectors from "./fixtures/type4-vectors.json";
import { newSigner, noEd25519, signerFromSeed } from "./keys";

const hex = (text: string): Uint8Array => {
  const bytes = fromHex(text);
  if (!bytes.ok) throw new Error(`bad hex ${text}`);
  return bytes.value;
};

const tagsOf = (count: number, value = "v"): Tag[] => Array.from({ length: count }, (_, i) => ({ name: `n${i}`, value }));

describe("encodeTags (Avro, as arbundles writes it)", () => {
  test("an empty list is zero bytes, not a lone terminator", () => {
    expect(encodeTags([])).toEqual(new Uint8Array(0));
  });

  test("one block: zigzag count, length-prefixed name and value, then a zero terminator", () => {
    expect(toHex(encodeTags([{ name: "a", value: "bc" }]))).toBe("02026104626300");
  });

  test("lengths are UTF-8 byte lengths", () => {
    expect(toHex(encodeTags([{ name: "é", value: "x" }]))).toBe("0204c3a9027800");
  });

  test("64 tags need a two-byte count", () => {
    expect(toHex(encodeTags(tagsOf(64)).subarray(0, 2))).toBe("8001");
  });
});

describe("tagProblem (ANS-104 limits)", () => {
  test("accepts ordinary tags", () => {
    expect(tagProblem(tagsOf(5))).toBeNull();
  });

  test("names each broken limit", () => {
    expect(tagProblem(tagsOf(129))).toBe("too-many-tags");
    expect(tagProblem([{ name: "", value: "x" }])).toBe("empty-name");
    expect(tagProblem([{ name: "x", value: "" }])).toBe("empty-value");
    expect(tagProblem([{ name: "x".repeat(1025), value: "x" }])).toBe("name-too-long");
    expect(tagProblem([{ name: "x", value: "x".repeat(3073) }])).toBe("value-too-long");
    expect(tagProblem(tagsOf(2, "x".repeat(2100)))).toBe("too-many-tag-bytes");
  });
});

describe("signDataItem reproduces the turbo-sdk type 4 corpus byte for byte", () => {
  for (const vector of vectors.vectors) {
    test(vector.name, async () => {
      const signer = await signerFromSeed(`turbo-upload type 4 corpus/${vector.name}`);
      const publicKey = base58Decode(vector.public_key_base58);
      expect(publicKey.ok && toHex(publicKey.value)).toBe(toHex(signer.publicKey));

      const item = await signDataItem({ tags: vector.tags, data: hex(vector.data_hex) }, signer);

      expect(toHex(item.bytes)).toBe(vector.signed_item_hex);
      expect(item.id).toBe(vector.id_b64url);
      expect(itemIdOf(item.signature)).toBe(vector.id_b64url);
    });
  }
});

describe("verifyItemSignature", () => {
  const content = { tags: [{ name: "Content-Type", value: "application/json" }], data: utf8("{}") };

  test("accepts the item as signed", async () => {
    const item = await signDataItem(content, await newSigner());
    expect(await verifyItemSignature(item)).toBe(true);
  });

  test("rejects a changed tag, changed data or another owner", async () => {
    const item = await signDataItem(content, await newSigner());
    const other = await newSigner();
    expect(await verifyItemSignature({ ...item, tags: [{ name: "Content-Type", value: "text/plain" }] })).toBe(false);
    expect(await verifyItemSignature({ ...item, data: utf8("[]") })).toBe(false);
    expect(await verifyItemSignature({ ...item, owner: other.publicKey })).toBe(false);
  });

  test("rejects a signature over the raw deep hash: type 4 signs its hex text", async () => {
    const signer = await newSigner();
    const rawSigner: Ed25519Signer = { publicKey: signer.publicKey, sign: (message) => signer.sign(hex(new TextDecoder().decode(message))) };
    const item = await signDataItem(content, rawSigner);
    expect(await verifyItemSignature(item)).toBe(false);
  });

  test("rejects wrong sizes without calling Web Crypto", async () => {
    const item = await signDataItem(content, await newSigner());
    expect(await verifyItemSignature({ ...item, owner: item.owner.subarray(0, 31) })).toBe(false);
    expect(await verifyItemSignature({ ...item, signature: item.signature.subarray(0, 63) })).toBe(false);
  });

  test("an owner key off the curve is a bad signature, never an unsupported platform", async () => {
    const item = await signDataItem(content, await newSigner());
    expect(await verifyItemSignature({ ...item, owner: offCurveKey() })).toBe(false);
  });
});

describe("ed25519Ready", () => {
  test("is true where Web Crypto verifies the RFC 8032 vector", async () => {
    expect(await ed25519Ready()).toBe(true);
  });

  test("is false where Web Crypto has no Ed25519, and then nothing verifies", async () => {
    const item = await signDataItem(content(), await newSigner());
    expect(await ed25519Ready(noEd25519)).toBe(false);
    expect(await verifyItemSignature(item, noEd25519)).toBe(false);
  });
});

function content() {
  return { tags: [{ name: "Content-Type", value: "application/json" }], data: utf8("{}") };
}

function offCurveKey(): Uint8Array {
  for (let i = 0; ; i++) {
    const bytes = sha256(utf8(`off-curve/${i}`));
    if (!isOnCurve(bytes)) return bytes;
  }
}

describe("signDataItem refuses what it cannot sign", () => {
  test("tags over the ANS-104 limits", async () => {
    await expect(signDataItem({ tags: [{ name: "", value: "x" }], data: new Uint8Array(0) }, await newSigner())).rejects.toThrow(RangeError);
  });

  test("a signer with a wrong key or signature size", async () => {
    const signer = await newSigner();
    const shortKey: Ed25519Signer = { publicKey: signer.publicKey.subarray(0, 31), sign: signer.sign };
    const shortSig: Ed25519Signer = { publicKey: signer.publicKey, sign: async (m) => (await signer.sign(m)).subarray(0, 63) };
    await expect(signDataItem({ tags: [], data: new Uint8Array(0) }, shortKey)).rejects.toThrow(RangeError);
    await expect(signDataItem({ tags: [], data: new Uint8Array(0) }, shortSig)).rejects.toThrow(RangeError);
  });
});
