import { describe, expect, test } from "bun:test";
import { MAX_REPLAY_BYTES, serializeLink, serializeReplay, sha256, toHex, utf8, type Replay } from "@baton/engine";
import { itemIdOf, verifyItemSignature } from "../src/data-item";
import { buildDeposit } from "../src/deposit";
import { readDepositTags } from "../src/deposit-tags";
import { hasPow, POW_BITS, powSeed } from "../src/pow";
import { TURBO_FREE_BYTES } from "../src/turbo";
import type { Network } from "../src/types";
import { DAY, honestReplay, testPlayer } from "../../verifier/test/fixtures";
import { linkOf, newGuest } from "../../verifier/test/link-fixtures";
import { newSigner } from "./keys";

const LOW_BITS = 8;

describe("buildDeposit for a run", () => {
  test("signs the run's canonical text with the project's tags and a proof of work over its digest", async () => {
    const replay = honestReplay(testPlayer(1), 60);
    const text = serializeReplay(replay);

    const item = await buildDeposit({ kind: "replay", replay }, { network: "devnet", signer: await newSigner(), powBits: LOW_BITS });

    expect(new TextDecoder().decode(item.data)).toBe(text);
    const label = readDepositTags(item.tags);
    expect(label).toEqual({
      ok: true,
      value: { network: "devnet", kind: "replay", day: DAY, game: replay.game, digest: toHex(sha256(utf8(text))), nonce: expect.any(Number) },
    });
    expect(label.ok && hasPow(powSeed(sha256(item.data), item.owner), label.value.nonce, LOW_BITS)).toBe(true);
    expect(await verifyItemSignature(item)).toBe(true);
    expect(item.id).toBe(itemIdOf(item.signature));
  });

  test("meets the production difficulty by default", async () => {
    const item = await buildDeposit({ kind: "replay", replay: honestReplay(testPlayer(2), 40) }, { network: "mainnet", signer: await newSigner() });
    const label = readDepositTags(item.tags);
    expect(label.ok && hasPow(powSeed(sha256(item.data), item.owner), label.value.nonce, POW_BITS)).toBe(true);
  });

  test("the largest run the verifier reads still fits Turbo's free tier", async () => {
    const base = honestReplay(testPlayer(3), 50);
    const padding = MAX_REPLAY_BYTES - serializeReplay({ ...base, inputs: "" }).length;
    const largest: Replay = { ...base, inputs: "A".repeat(padding) };
    expect(utf8(serializeReplay(largest)).length).toBe(MAX_REPLAY_BYTES);

    const item = await buildDeposit({ kind: "replay", replay: largest }, { network: "mainnet", signer: await newSigner(), powBits: LOW_BITS });

    expect(item.bytes.length).toBeLessThanOrEqual(TURBO_FREE_BYTES);
  });

  test("refuses a run the verifier would refuse for its size", async () => {
    const base = honestReplay(testPlayer(4), 50);
    const tooLarge: Replay = { ...base, inputs: "A".repeat(MAX_REPLAY_BYTES) };
    await expect(buildDeposit({ kind: "replay", replay: tooLarge }, { network: "devnet", signer: await newSigner(), powBits: LOW_BITS })).rejects.toThrow(RangeError);
  });

  test("refuses a network other than devnet or mainnet", async () => {
    const replay = honestReplay(testPlayer(5), 50);
    const options = { network: "testnet" as Network, signer: await newSigner(), powBits: LOW_BITS };
    await expect(buildDeposit({ kind: "replay", replay }, options)).rejects.toThrow(RangeError);
  });
});

describe("buildDeposit for a wallet link", () => {
  test("signs the link's canonical text, tagged with its day and no game", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, testPlayer(800));

    const item = await buildDeposit({ kind: "link", link }, { network: "devnet", signer: await newSigner(), powBits: LOW_BITS });

    expect(new TextDecoder().decode(item.data)).toBe(serializeLink(link));
    const label = readDepositTags(item.tags);
    expect(label.ok && label.value).toMatchObject({ kind: "link", day: DAY, game: null, network: "devnet" });
    expect(await verifyItemSignature(item)).toBe(true);
  });
});
