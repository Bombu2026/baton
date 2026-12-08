import { describe, expect, test } from "bun:test";
import { APP_SALT_DEV, serializeLink, sha256, toHex, utf8 } from "@baton/engine";
import { ed25519Available, linkId, resolveLinks, verifyLink } from "../src/link";
import { DAY, offCurvePlayer, testPlayer } from "./fixtures";
import { linkOf, newGuest, noEd25519, storedLink } from "./link-fixtures";

const WALLET = testPlayer(500);
const OTHER_WALLET = testPlayer(501);
const LOW_ORDER = "11111111111111111111111111111111";
const check = { appSalt: APP_SALT_DEV };

describe("verifyLink", () => {
  test("accepts a link signed by the key it names as guest", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, WALLET);

    expect(link).toMatchObject({ format: 1, guest: guest.key, wallet: WALLET, day: DAY });
    expect(await verifyLink(link, check)).toEqual({ ok: true });
  });

  test("refuses a link a third party signed for someone else's guest key", async () => {
    const victim = await newGuest();
    const thief = await newGuest();
    const forged = await linkOf(thief, OTHER_WALLET);

    const verdict = await verifyLink({ ...forged, guest: victim.key }, check);

    expect(verdict).toMatchObject({ ok: false, reason: "bad-signature" });
  });

  test("refuses a link whose wallet, day or signature was changed", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, WALLET);
    const other = await linkOf(guest, OTHER_WALLET);

    for (const tampered of [{ ...link, wallet: OTHER_WALLET }, { ...link, day: DAY + 1 }, { ...link, signature: other.signature }]) {
      expect(await verifyLink(tampered, check)).toMatchObject({ ok: false, reason: "bad-signature" });
    }
  });

  test("refuses a link signed for another deployment", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, WALLET, DAY, new Uint8Array(32).fill(9));

    expect(await verifyLink(link, check)).toMatchObject({ ok: false, reason: "bad-signature" });
  });

  test("refuses a wallet off the curve, of low order, or equal to the guest key", async () => {
    const guest = await newGuest();

    expect(await verifyLink(await linkOf(guest, offCurvePlayer(1)), check)).toEqual({ ok: false, reason: "invalid-wallet", detail: "off-curve" });
    expect(await verifyLink(await linkOf(guest, LOW_ORDER), check)).toEqual({ ok: false, reason: "invalid-wallet", detail: "low-order" });
    expect(await verifyLink(await linkOf(guest, guest.key), check)).toEqual({ ok: false, reason: "invalid-wallet", detail: "same-as-guest" });
  });

  test("refuses a guest key no signer can hold", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, WALLET);

    expect(await verifyLink({ ...link, guest: LOW_ORDER }, check)).toEqual({ ok: false, reason: "invalid-guest", detail: "low-order" });
  });

  test("says so when Web Crypto has no Ed25519, instead of guessing", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, WALLET);

    expect(await verifyLink(link, { ...check, subtle: noEd25519 })).toMatchObject({ ok: false, reason: "unsupported" });
  });
});

describe("ed25519Available", () => {
  test("is true where Web Crypto checks the RFC 8032 vector, false where it cannot", async () => {
    expect(await ed25519Available()).toBe(true);
    expect(await ed25519Available(noEd25519)).toBe(false);
  });
});

describe("linkId", () => {
  test("is the SHA-256 of the canonical text", async () => {
    const link = await linkOf(await newGuest(), WALLET);

    expect(linkId(link)).toBe(toHex(sha256(utf8(serializeLink(link)))));
  });
});

describe("resolveLinks", () => {
  const opts = { day: DAY, appSalt: APP_SALT_DEV };

  test("maps each guest key to the wallet of its first valid link", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, WALLET);

    const resolution = await resolveLinks([storedLink("l1", 4, link)], opts);

    expect(resolution.wallets.get(guest.key)).toBe(WALLET);
    expect(resolution.accepted).toEqual([{ id: "l1", height: 4, guest: guest.key, wallet: WALLET }]);
    expect(resolution.rejected).toEqual([]);
    expect(resolution.ignored).toEqual([]);
  });

  test("keeps the first link of a guest and reports a later one to another address", async () => {
    const guest = await newGuest();
    const first = await linkOf(guest, WALLET);
    const second = await linkOf(guest, OTHER_WALLET);
    const again = await linkOf(guest, WALLET);

    const resolution = await resolveLinks([storedLink("b-second", 9, second), storedLink("c-again", 12, again), storedLink("a-first", 3, first)], opts);

    expect(resolution.wallets.get(guest.key)).toBe(WALLET);
    expect(resolution.ignored).toEqual([
      { id: "b-second", guest: guest.key, wallet: OTHER_WALLET, reason: "conflict", kept: "a-first" },
      { id: "c-again", guest: guest.key, wallet: WALLET, reason: "repeat", kept: "a-first" },
    ]);
  });

  test("breaks a height tie by the lower id", async () => {
    const guest = await newGuest();
    const one = await linkOf(guest, WALLET);
    const two = await linkOf(guest, OTHER_WALLET);

    const resolution = await resolveLinks([storedLink("zz", 5, one), storedLink("aa", 5, two)], opts);

    expect(resolution.wallets.get(guest.key)).toBe(OTHER_WALLET);
  });

  test("lets a forged earlier link block nothing: the first valid one wins", async () => {
    const victim = await newGuest();
    const thief = await newGuest();
    const forged = { ...(await linkOf(thief, OTHER_WALLET)), guest: victim.key };
    const honest = await linkOf(victim, WALLET);

    const resolution = await resolveLinks([storedLink("forged", 1, forged), storedLink("honest", 2, honest)], opts);

    expect(resolution.wallets.get(victim.key)).toBe(WALLET);
    expect(resolution.rejected).toEqual([{ id: "forged", reason: "bad-signature" }]);
  });

  test("refuses a link of another day, even one validly signed", async () => {
    const guest = await newGuest();
    const yesterday = await linkOf(guest, WALLET, DAY - 1);

    const resolution = await resolveLinks([storedLink("old", 1, yesterday)], opts);

    expect(resolution.wallets.size).toBe(0);
    expect(resolution.rejected).toEqual([{ id: "old", reason: "wrong-day" }]);
  });

  test("refuses malformed entries, unreadable links and one id with two contents", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, WALLET);
    const other = await linkOf(guest, OTHER_WALLET);

    const resolution = await resolveLinks(
      [
        { id: "", height: 1, link: serializeLink(link) },
        { id: "neg", height: -1, link: serializeLink(link) },
        { id: "junk", height: 1, link: "{nope" },
        { id: "extra", height: 1, link: { ...link, bonus: 1 } },
        { id: "pretty", height: 1, link: JSON.stringify(link, null, 1) },
        storedLink("dup", 1, link),
        storedLink("dup", 2, other),
      ],
      opts,
    );

    expect(resolution.wallets.size).toBe(0);
    expect(resolution.rejected).toEqual([
      { id: "", reason: "bad-entry" },
      { id: "dup", reason: "duplicate-id" },
      { id: "extra", reason: "parse-unknown-field" },
      { id: "junk", reason: "parse-invalid-json" },
      { id: "neg", reason: "bad-entry" },
      { id: "pretty", reason: "parse-non-canonical" },
    ]);
  });

  test("merges copies of one id with the same content and keeps the lowest height", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, WALLET);

    const resolution = await resolveLinks([storedLink("same", 8, link), storedLink("same", 2, link)], opts);

    expect(resolution.accepted).toEqual([{ id: "same", height: 2, guest: guest.key, wallet: WALLET }]);
  });

  test("makes nobody payable where Web Crypto has no Ed25519", async () => {
    const guest = await newGuest();
    const link = await linkOf(guest, WALLET);

    const resolution = await resolveLinks([storedLink("l1", 1, link)], { ...opts, subtle: noEd25519 });

    expect(resolution.wallets.size).toBe(0);
    expect(resolution.rejected).toEqual([{ id: "l1", reason: "unsupported" }]);
  });
});
