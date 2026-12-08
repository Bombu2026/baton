import { describe, expect, test } from "bun:test";
import { base64UrlEncode } from "../src/core/base64url";
import { utf8 } from "../src/core/bytes";
import { LINK_SIGNATURE_BYTES, linkMessage, MAX_LINK_BYTES, parseLink, serializeLink, type WalletLink } from "../src/core/link";
import { APP_SALT_DEV } from "../src/core/seeds";
import { testPlayer } from "../src/testing/players";
import { unwrap, unwrapErr } from "./helpers";

const base: WalletLink = {
  format: 1,
  guest: testPlayer(0),
  wallet: testPlayer(1),
  day: 20_794,
  signature: base64UrlEncode(new Uint8Array(LINK_SIGNATURE_BYTES).fill(7)),
};

const withField = (field: string, value: unknown): Record<string, unknown> => ({ ...base, [field]: value });

describe("parseLink accepts an honest link", () => {
  test("reads an object and returns a frozen copy", () => {
    const parsed = unwrap(parseLink({ ...base }));
    expect(parsed).toEqual(base);
    expect(parsed).not.toBe(base);
    expect(Object.isFrozen(parsed)).toBe(true);
  });

  test("reads its canonical text, in a fixed key order", () => {
    const text = serializeLink(base);
    expect(text).toBe(JSON.stringify({ format: 1, guest: base.guest, wallet: base.wallet, day: base.day, signature: base.signature }));
    expect(unwrap(parseLink(text))).toEqual(base);
    expect(serializeLink({ signature: base.signature, day: base.day, wallet: base.wallet, guest: base.guest, format: 1 })).toBe(text);
  });
});

describe("parseLink refuses anything else", () => {
  test("text that is not JSON, not an object, or too large", () => {
    expect(unwrapErr(parseLink("{oops")).code).toBe("invalid-json");
    expect(unwrapErr(parseLink("[1]")).code).toBe("not-object");
    expect(unwrapErr(parseLink(null)).code).toBe("not-object");
    expect(unwrapErr(parseLink("x".repeat(MAX_LINK_BYTES + 1))).code).toBe("too-large");
  });

  test("a missing, an extra or a wrongly typed field", () => {
    const { signature: _dropped, ...unsigned } = base;
    expect(unwrapErr(parseLink(unsigned))).toEqual({ code: "missing-field", field: "signature" });
    expect(unwrapErr(parseLink({ ...base, player: base.guest }))).toEqual({ code: "unknown-field", field: "player" });
    expect(unwrapErr(parseLink(withField("format", 2)))).toEqual({ code: "unsupported-format", field: "format" });
    for (const [field, value] of [
      ["guest", "0OIl".repeat(10)],
      ["guest", base.guest.slice(0, 20)],
      ["wallet", 42],
      ["wallet", `${base.wallet}${base.wallet}`],
      ["day", -1],
      ["day", 1.5],
      ["day", 0x1_0000_0000],
      ["day", "20794"],
      ["signature", base.signature.slice(1)],
      ["signature", `${base.signature}A`],
      ["signature", `${base.signature.slice(0, -1)}+`],
    ] as const) {
      expect(unwrapErr(parseLink(withField(field, value)))).toEqual({ code: "invalid-field", field });
    }
  });

  test("a signature whose unused bits are not zero", () => {
    const last = base.signature.at(-1)!;
    const tweaked = `${base.signature.slice(0, -1)}${last === "B" ? "C" : "B"}`;
    expect(unwrapErr(parseLink(withField("signature", tweaked)))).toEqual({ code: "invalid-field", field: "signature" });
  });

  test("text in another spelling than the canonical one", () => {
    expect(unwrapErr(parseLink(JSON.stringify(base, null, 2))).code).toBe("non-canonical");
    expect(unwrapErr(parseLink(serializeLink(base).replace('"format":1', '"format":1,"format":1'))).code).toBe("non-canonical");
  });
});

describe("linkMessage", () => {
  const guest = new Uint8Array(32).fill(1);
  const wallet = new Uint8Array(32).fill(2);
  const message = linkMessage(APP_SALT_DEV, 20_794, guest, wallet);

  test("is the tag, the app salt, the day, the guest key and the wallet, in that order", () => {
    const tag = utf8("baton/link/v1");
    expect(message.length).toBe(tag.length + 32 + 4 + 32 + 32);
    expect([...message.slice(0, tag.length)]).toEqual([...tag]);
    expect([...message.slice(tag.length, tag.length + 32)]).toEqual([...APP_SALT_DEV]);
    expect([...message.slice(tag.length + 32, tag.length + 36)]).toEqual([0x3a, 0x51, 0, 0]);
    expect(message.slice(-64, -32)).toEqual(guest);
    expect(message.slice(-32)).toEqual(wallet);
  });

  test("changes with every part it binds", () => {
    const variants = [
      linkMessage(new Uint8Array(32), 20_794, guest, wallet),
      linkMessage(APP_SALT_DEV, 20_795, guest, wallet),
      linkMessage(APP_SALT_DEV, 20_794, wallet, wallet),
      linkMessage(APP_SALT_DEV, 20_794, guest, guest),
    ];
    for (const variant of variants) expect(variant).not.toEqual(message);
  });

  test("refuses parts of the wrong size", () => {
    expect(() => linkMessage(new Uint8Array(31), 1, guest, wallet)).toThrow(RangeError);
    expect(() => linkMessage(APP_SALT_DEV, -1, guest, wallet)).toThrow(RangeError);
    expect(() => linkMessage(APP_SALT_DEV, 1, guest.slice(1), wallet)).toThrow(RangeError);
    expect(() => linkMessage(APP_SALT_DEV, 1, guest, new Uint8Array(33))).toThrow(RangeError);
  });
});
