import { describe, expect, test } from "bun:test";
import { utf8 } from "@baton/engine";
import { signDataItem, type SignedItem } from "../src/data-item";
import { TURBO_TESTNET_UPLOAD_URL, TURBO_UPLOAD_URL, uploadDataItem } from "../src/turbo";
import type { Fetch } from "../src/types";
import { newSigner } from "./keys";

interface Call {
  readonly url: string;
  readonly method: string;
  readonly contentType: string | null;
  readonly body: Uint8Array;
  readonly signal: AbortSignal | null;
}

// Records every request and answers with `reply`. No request leaves the process.
function recorder(reply: (call: Call) => Response | Promise<Response>): { readonly fetch: Fetch; readonly calls: Call[] } {
  const calls: Call[] = [];
  const fetch: Fetch = async (url, init) => {
    const call: Call = {
      url,
      method: init?.method ?? "GET",
      contentType: new Headers(init?.headers).get("content-type"),
      body: init?.body instanceof Uint8Array ? init.body : new Uint8Array(0),
      signal: init?.signal ?? null,
    };
    calls.push(call);
    return reply(call);
  };
  return { fetch, calls };
}

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const text = (body: string, status: number): Response => new Response(body, { status });

async function item(): Promise<SignedItem> {
  return signDataItem({ tags: [{ name: "Content-Type", value: "application/json" }], data: utf8("{}") }, await newSigner());
}

describe("uploadDataItem", () => {
  test("POSTs the item's bytes as an octet stream to /v1/tx and returns Turbo's receipt", async () => {
    const signed = await item();
    const net = recorder(() => json({ id: signed.id, timestamp: 1_796_673_000_123, deadlineHeight: 2_058_116, winc: "0", owner: "x" }));

    const result = await uploadDataItem(signed, { fetch: net.fetch });

    expect(net.calls).toHaveLength(1);
    expect(net.calls[0]).toMatchObject({ url: `${TURBO_UPLOAD_URL}/v1/tx`, method: "POST", contentType: "application/octet-stream" });
    expect(net.calls[0]!.body).toEqual(signed.bytes);
    expect(result).toEqual({ ok: true, receipt: { id: signed.id, timestamp: 1_796_673_000_123, deadlineHeight: 2_058_116, winc: "0" } });
  });

  test("takes another service, with or without a trailing slash, and passes the abort signal", async () => {
    const signed = await item();
    const net = recorder(() => json({ id: signed.id }));
    const signal = new AbortController().signal;

    const result = await uploadDataItem(signed, { fetch: net.fetch, uploadUrl: `${TURBO_TESTNET_UPLOAD_URL}/`, signal });

    expect(net.calls[0]!.url).toBe(`${TURBO_TESTNET_UPLOAD_URL}/v1/tx`);
    expect(net.calls[0]!.signal).toBe(signal);
    expect(result).toEqual({ ok: true, receipt: { id: signed.id, timestamp: null, deadlineHeight: null, winc: null } });
  });

  test("a 402 says the free tier or the balance does not cover the item, and that retrying will not help", async () => {
    const net = recorder(() => text("Insufficient balance", 402));
    const result = await uploadDataItem(await item(), { fetch: net.fetch });
    expect(result).toEqual({ ok: false, error: { kind: "payment-required", status: 402, retryable: false, detail: "Insufficient balance" } });
  });

  test("other refusals are final, overload and server errors are worth a retry", async () => {
    const signed = await item();
    const cases: readonly [number, string, boolean][] = [
      [400, "rejected", false],
      [413, "rejected", false],
      [408, "unavailable", true],
      [429, "unavailable", true],
      [503, "unavailable", true],
      [304, "bad-response", false],
    ];
    for (const [status, kind, retryable] of cases) {
      const result = await uploadDataItem(signed, { fetch: recorder(() => text("no", status)).fetch });
      expect(result).toEqual({ ok: false, error: { kind, status, retryable, detail: "no" } } as never);
    }
  });

  test("a network failure is reported, never thrown", async () => {
    const fetch: Fetch = () => Promise.reject(new TypeError("fetch failed"));
    const result = await uploadDataItem(await item(), { fetch });
    expect(result).toEqual({ ok: false, error: { kind: "network", status: null, retryable: true, detail: "fetch failed" } });
  });

  test("a 200 that is not a receipt for this item is a bad response: an HTML page, another id, no id", async () => {
    const signed = await item();
    for (const reply of [text("<!doctype html><html></html>", 200), json({ id: "another-id" }), json({ timestamp: 1 }), json([signed.id])]) {
      const result = await uploadDataItem(signed, { fetch: recorder(() => reply.clone()).fetch });
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error.kind).toBe("bad-response");
    }
  });

  test("keeps at most 200 characters of what the service said", async () => {
    const result = await uploadDataItem(await item(), { fetch: recorder(() => text("x".repeat(5000), 400)).fetch });
    expect(!result.ok && result.error.detail.length).toBe(200);
  });
});
