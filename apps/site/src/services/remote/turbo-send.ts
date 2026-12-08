import { TURBO_UPLOAD_URL, uploadDataItem, type Fetch, type UploadErrorKind } from '@baton/storage';
import type { BuiltItem } from './deposit-build';

export type SendOutcome = { readonly ok: true } | { readonly ok: false; readonly retryable: boolean; readonly message: string };

// Turbo answers 202 without a receipt when it already holds the item (turbo-upload-service,
// `DataItemExistsWarning`). A retry sends the same bytes, so that answer means the item went.
const ALREADY_HELD = 202;

// Short words for the player. What the service said is third-party text: it is never shown.
const MESSAGES: Readonly<Record<UploadErrorKind, string>> = {
  'payment-required': 'Arweave asked for payment.',
  rejected: 'Arweave refused it.',
  unavailable: 'Arweave did not answer.',
  network: 'Arweave did not answer.',
  'bad-response': 'Arweave sent an odd answer.',
};

export async function sendItem(item: BuiltItem, fetch: Fetch, uploadUrl: string = TURBO_UPLOAD_URL): Promise<SendOutcome> {
  let status: number | null = null;
  const watched: Fetch = async (url, init) => {
    const response = await fetch(url, init);
    status = response.status;
    return response;
  };
  const result = await uploadDataItem(item, { fetch: watched, uploadUrl });
  if (result.ok) return { ok: true };
  if (result.error.kind === 'bad-response' && status === ALREADY_HELD) return { ok: true };
  return { ok: false, retryable: result.error.retryable, message: MESSAGES[result.error.kind] };
}

/** The fetch standard caps the bodies of a page's keepalive requests in flight at 64 KiB in all. */
export const KEEPALIVE_BUDGET = 64 * 1024;

// A keepalive request outlives the page: an upload started just before the tab closes still lands.
// Items in flight share the budget. Past it, or when the browser refuses keepalive, a plain request
// goes: Turbo takes the same item twice as one.
export function keepaliveSender(fetch: Fetch, uploadUrl?: string): (item: BuiltItem) => Promise<SendOutcome> {
  let inFlight = 0;
  const outliving: Fetch = (url, init) => fetch(url, { ...init, keepalive: true }).catch(() => fetch(url, init));
  return async (item) => {
    const size = item.bytes.length;
    if (inFlight + size > KEEPALIVE_BUDGET) return sendItem(item, fetch, uploadUrl);
    inFlight += size;
    try {
      return await sendItem(item, outliving, uploadUrl);
    } finally {
      inFlight -= size;
    }
  };
}
