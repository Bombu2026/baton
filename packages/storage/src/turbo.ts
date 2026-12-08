import type { SignedItem } from "./data-item";
import type { Fetch } from "./types";

/** Production upload service. Its `/v1/info` gave `freeUploadLimitBytes: 107520` on 2026-12-08. */
export const TURBO_UPLOAD_URL = "https://upload.ardrive.io";
/** Testnet upload service, from `@ardrive/turbo-upload`. Items posted there are not permanent. */
export const TURBO_TESTNET_UPLOAD_URL = "https://upload.services.ar-io.dev";
/** Items up to this size upload free, within the signer's and the IP's quotas. Service policy: it can change. */
export const TURBO_FREE_BYTES = 107_520;

export interface TurboReceipt {
  readonly id: string;
  /** Milliseconds, as Turbo signs it. Not an Arweave block time: the verifier never reads it. */
  readonly timestamp: number | null;
  readonly deadlineHeight: number | null;
  readonly winc: string | null;
}

/**
 * `payment-required`: 402, the free tier or the balance does not cover the item.
 * `rejected`: any other 4xx. `unavailable`: 408, 429 or 5xx. `network`: no HTTP answer.
 * `bad-response`: a 2xx that is not a JSON receipt carrying this item's id.
 */
export type UploadErrorKind = "payment-required" | "rejected" | "unavailable" | "network" | "bad-response";

export interface UploadError {
  readonly kind: UploadErrorKind;
  readonly status: number | null;
  readonly retryable: boolean;
  /** What the service said, cut to 200 characters. Text from a third party: show it, never run it. */
  readonly detail: string;
}

export type UploadResult = { readonly ok: true; readonly receipt: TurboReceipt } | { readonly ok: false; readonly error: UploadError };

export interface UploadOptions {
  readonly fetch: Fetch;
  /** Defaults to `TURBO_UPLOAD_URL`. */
  readonly uploadUrl?: string;
  readonly signal?: AbortSignal;
}

const MAX_DETAIL_CHARS = 200;
const PAYMENT_REQUIRED = 402;
const RETRYABLE = new Set([408, 429]);
const SERVER_ERROR = 500;
const CLIENT_ERROR = 400;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const numberOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) ? value : null);
const failure = (kind: UploadErrorKind, status: number | null, retryable: boolean, detail: string): UploadResult => ({
  ok: false,
  error: { kind, status, retryable, detail: detail.slice(0, MAX_DETAIL_CHARS) },
});

function errorKind(status: number): UploadErrorKind {
  if (status === PAYMENT_REQUIRED) return "payment-required";
  if (RETRYABLE.has(status) || status >= SERVER_ERROR) return "unavailable";
  return status >= CLIENT_ERROR ? "rejected" : "bad-response";
}

function receiptOf(id: string, body: string): UploadResult {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return failure("bad-response", null, false, body);
  }
  if (!isObject(value) || value.id !== id) return failure("bad-response", null, false, body);
  const winc = typeof value.winc === "string" ? value.winc : null;
  return { ok: true, receipt: { id, timestamp: numberOrNull(value.timestamp), deadlineHeight: numberOrNull(value.deadlineHeight), winc } };
}

/** POSTs a signed item to Turbo's `/v1/tx`. Never throws for an HTTP or network failure: it says which one. */
export async function uploadDataItem(item: Pick<SignedItem, "id" | "bytes">, opts: UploadOptions): Promise<UploadResult> {
  const endpoint = `${(opts.uploadUrl ?? TURBO_UPLOAD_URL).replace(/\/$/, "")}/v1/tx`;
  const init: RequestInit = { method: "POST", headers: { "content-type": "application/octet-stream" }, body: new Uint8Array(item.bytes) };
  let response: Response;
  let body: string;
  try {
    response = await opts.fetch(endpoint, opts.signal === undefined ? init : { ...init, signal: opts.signal });
    body = await response.text();
  } catch (error: unknown) {
    return failure("network", null, true, error instanceof Error ? error.message : String(error));
  }
  if (response.ok) return receiptOf(item.id, body);
  const kind = errorKind(response.status);
  return failure(kind, response.status, kind === "unavailable", body);
}
