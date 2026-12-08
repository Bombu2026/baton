import { describe, expect, test } from "bun:test";
import { addressToBase58, clusterConfig, KeypairError } from "@baton/chain";
import { base58Encode, base64UrlEncode, sha256 } from "@baton/engine";
import { parseArgs, parseU64 } from "../lib/args";
import { resolveCluster } from "../lib/cluster";
import { KeyFileError, loadSigner } from "../lib/key";
import { MAX_MEMO_BYTES, parsePayMemo, payMemo } from "../lib/memo";
import { parseVerifierReport, parseWinner } from "../lib/report";
import { closedDayAt, payableDayAt, payoutWindow, windowPosition } from "../lib/window";
import { DAY, DIGEST, newSecret, newSigner, reportBytes, WINDOW_OPEN } from "./helpers";

describe("payout window, as logic.rs", () => {
  test("day 20794 opens at C + 2 h and lasts 24 h", () => {
    expect(payoutWindow(DAY)).toEqual({ open: 1_796_695_200n, end: 1_796_781_600n });
  });

  test("the bounds are half open", () => {
    expect(windowPosition(DAY, WINDOW_OPEN - 1n)).toBe("too-early");
    expect(windowPosition(DAY, WINDOW_OPEN)).toBe("open");
    expect(windowPosition(DAY, WINDOW_OPEN + 86_399n)).toBe("open");
    expect(windowPosition(DAY, WINDOW_OPEN + 86_400n)).toBe("too-late");
  });

  test("the payable day switches at 02:00 UTC", () => {
    expect(payableDayAt(WINDOW_OPEN)).toBe(DAY);
    expect(payableDayAt(WINDOW_OPEN - 1n)).toBe(DAY - 1n);
    expect(payableDayAt(86_400n + 7_199n)).toBeNull();
  });

  test("the closed day switches at midnight UTC", () => {
    const midnight = (DAY + 1n) * 86_400n;
    expect(closedDayAt(midnight)).toBe(DAY);
    expect(closedDayAt(midnight - 1n)).toBe(DAY - 1n);
    expect(closedDayAt(86_399n)).toBeNull();
  });
});

describe("pay memo", () => {
  const listId = base64UrlEncode(sha256(new Uint8Array([1, 2, 3])));

  test("holds the day, the list id and the digest in about 140 bytes", () => {
    const memo = payMemo(DAY, listId, DIGEST);
    expect(memo).toBe(`baton/pay/v1 day=20794 list=${listId} digest=${DIGEST}`);
    expect(new TextEncoder().encode(memo).length).toBeLessThan(150);
    expect(MAX_MEMO_BYTES).toBe(256);
  });

  test("reads back what it writes and refuses anything else", () => {
    expect(parsePayMemo(payMemo(DAY, listId, DIGEST))).toEqual({ day: DAY, listId, digest: DIGEST });
    expect(parsePayMemo(`baton/pay/v1 day=20794 list=${listId} digest=${DIGEST} extra`)).toBeNull();
    expect(parsePayMemo("hello")).toBeNull();
  });

  test("refuses a malformed digest or list id", () => {
    expect(() => payMemo(DAY, listId, "XYZ")).toThrow();
    expect(() => payMemo(DAY, "bad id!", DIGEST)).toThrow();
  });
});

describe("parseArgs", () => {
  const spec = { values: ["--day", "--cluster"], flags: ["--dry-run"] } as const;

  test("reads values and flags", () => {
    const parsed = parseArgs(["--day", "7", "--dry-run", "--cluster", "devnet"], spec);
    expect(parsed.ok && parsed.value.values.get("--day")).toBe("7");
    expect(parsed.ok && parsed.value.flags.has("--dry-run")).toBe(true);
  });

  test("refuses unknown options, missing values, repeats and stray words", () => {
    expect(parseArgs(["--nope", "1"], spec)).toEqual({ ok: false, error: "unknown option --nope" });
    expect(parseArgs(["--day"], spec)).toEqual({ ok: false, error: "--day needs a value" });
    expect(parseArgs(["--day", "1", "--day", "2"], spec)).toEqual({ ok: false, error: "--day is given twice" });
    expect(parseArgs(["oops"], spec)).toEqual({ ok: false, error: "unexpected argument oops" });
  });

  test("parseU64 takes decimal digits only", () => {
    expect(parseU64("20794", "--day")).toEqual({ ok: true, value: 20794n });
    expect(parseU64(undefined, "--day")).toEqual({ ok: true, value: null });
    expect(parseU64("-1", "--day").ok).toBe(false);
    expect(parseU64("1e3", "--day").ok).toBe(false);
    expect(parseU64("18446744073709551616", "--day").ok).toBe(false);
  });
});

describe("resolveCluster", () => {
  test("devnet uses the engraved devnet keys and the public RPC", () => {
    const resolved = resolveCluster("devnet", undefined);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.rpcUrl).toBe("https://api.devnet.solana.com");
    expect(addressToBase58(resolved.value.config.programId)).toBe("BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo");
    expect(resolved.value.arweaveNetwork).toBe("devnet");
  });

  test("local runs the devnet build on a local validator only", () => {
    const local = resolveCluster("local", undefined);
    expect(local.ok && local.value.rpcUrl).toBe("http://127.0.0.1:8899");
    expect(resolveCluster("local", "http://localhost:18899").ok).toBe(true);
    expect(resolveCluster("local", "https://api.devnet.solana.com").ok).toBe(false);
  });

  test("mainnet is refused while abi.json holds placeholder keys", () => {
    expect(clusterConfig("mainnet").placeholderKeys).toBe(true);
    const mainnet = resolveCluster("mainnet", undefined);
    expect(mainnet.ok).toBe(false);
    expect(!mainnet.ok && mainnet.error).toContain("placeholder");
  });

  test("refuses an unknown cluster, a missing one and a plain-http public RPC", () => {
    expect(resolveCluster("testnet", undefined).ok).toBe(false);
    expect(resolveCluster(undefined, undefined).ok).toBe(false);
    expect(resolveCluster("devnet", "http://api.devnet.solana.com").ok).toBe(false);
    expect(resolveCluster("devnet", "not a url").ok).toBe(false);
  });
});

describe("parseVerifierReport", () => {
  const wallet = "4dDydmEYZKiBHEZSjCZ7PWXux15TFW9TXoEiAuXQjaBV";

  test("reads the day, the payable wallet, the digest and a content id of the file", () => {
    const bytes = reportBytes({ wallet });
    const parsed = parseVerifierReport(bytes);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value).toMatchObject({ day: 20794, network: "devnet", complete: true, digest: DIGEST });
    expect(parsed.value.payable?.wallet).toBe(wallet);
    expect(parsed.value.listId).toBe(base64UrlEncode(sha256(bytes)));
  });

  test("tells an Arweave report from a --links one, which has no network", () => {
    const arweave = parseVerifierReport(reportBytes({ wallet }));
    const files = parseVerifierReport(reportBytes({ wallet, files: true }));
    expect(arweave.ok && [arweave.value.origin, arweave.value.network]).toEqual(["arweave", "devnet"]);
    expect(files.ok && [files.value.origin, files.value.network]).toEqual(["files", null]);
  });

  test("an incomplete source makes the report incomplete", () => {
    const parsed = parseVerifierReport(reportBytes({ wallet, sourceComplete: false }));
    expect(parsed.ok && parsed.value.complete).toBe(false);
  });

  test("payable null is no winner", () => {
    const parsed = parseVerifierReport(reportBytes({ wallet: null }));
    expect(parsed.ok && parsed.value.payable).toBeNull();
  });

  test("refuses what is not a verifier report", () => {
    const text = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
    expect(parseVerifierReport(new TextEncoder().encode("{")).ok).toBe(false);
    expect(parseVerifierReport(text([])).ok).toBe(false);
    expect(parseVerifierReport(reportBytes({ digest: "zz" })).ok).toBe(false);
    expect(parseVerifierReport(text({ day: -1, digest: DIGEST, complete: true, payable: null })).ok).toBe(false);
    expect(parseVerifierReport(text({ day: 1, digest: DIGEST, complete: "yes", payable: null })).ok).toBe(false);
    expect(parseVerifierReport(text({ day: 1, digest: DIGEST, complete: true, payable: { wallet: 7 } })).ok).toBe(false);
    expect(parseVerifierReport(reportBytes({ network: "testnet" })).ok).toBe(false);
  });
});

describe("parseWinner", () => {
  test("accepts a canonical base58 key on the curve", async () => {
    const signer = await newSigner();
    const text = addressToBase58(signer.address);
    const parsed = parseWinner(text);
    expect(parsed.ok && addressToBase58(parsed.value)).toBe(text);
  });

  test("refuses bad base58, a wrong length, a non-canonical text and an off-curve key", () => {
    expect(parseWinner("0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl")).toEqual({ ok: false, error: "invalid-base58" });
    expect(parseWinner("abc")).toEqual({ ok: false, error: "invalid-length" });
    expect(parseWinner(" 4dDydmEYZKiBHEZSjCZ7PWXux15TFW9TXoEiAuXQjaBV")).toEqual({ ok: false, error: "invalid-base58" });
    expect(parseWinner(addressToBase58(clusterConfig("devnet").pot))).toEqual({ ok: false, error: "off-curve" });
  });
});

describe("loadSigner", () => {
  test("reads a Solana CLI JSON keypair or the same 64 bytes in base58", async () => {
    const secret = await newSecret();
    const expected = base58Encode(secret.slice(32));
    const fromJson = await loadSigner("k.json", async () => JSON.stringify([...secret]));
    const fromBase58 = await loadSigner("k.txt", async () => `${base58Encode(secret)}\n`);
    expect(addressToBase58(fromJson.address)).toBe(expected);
    expect(addressToBase58(fromBase58.address)).toBe(expected);
  });

  test("refuses a wrong length or a mismatched public key, with a code and nothing read", async () => {
    const secret = await newSecret();
    const short = loadSigner("k", async () => base58Encode(secret.slice(0, 40)));
    await expect(short).rejects.toBeInstanceOf(KeypairError);
    const swapped = new Uint8Array([...secret.slice(0, 32), ...(await newSecret()).slice(32)]);
    const mismatch = await loadSigner("k", async () => base58Encode(swapped)).catch((e: unknown) => e);
    expect(mismatch).toBeInstanceOf(KeypairError);
    expect((mismatch as KeypairError).message).toBe("keypair rejected: public-key-mismatch");
    await expect(loadSigner("k", async () => "not base58 0OIl")).rejects.toBeInstanceOf(KeypairError);
  });

  test("an unreadable key file gives a code, never its path nor the system message", async () => {
    const path = "/nowhere/secret-path.json";
    const failure = await loadSigner(path, async () => {
      throw new Error(`ENOENT: no such file or directory, open '${path}'`);
    }).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(KeyFileError);
    expect(String((failure as Error).message)).not.toContain("secret-path");
    expect((failure as KeyFileError).code).toBe("unreadable");
  });
});
