import { parseLink, parseReplay } from '@baton/engine';
import { buildDeposit, DEPOSIT_KINDS, isNetwork, webCryptoSigner, type DepositContent, type DepositKind, type Network } from '@baton/storage';

// Builds the signed data item of a run or a wallet link. The proof of work makes this slow on
// purpose: the page calls it through a module worker (worker-build.ts), tests call it directly.

export interface BuildRequest {
  readonly kind: DepositKind;
  /** The canonical text, as filed in this browser. */
  readonly text: string;
  readonly network: Network;
  /** Tests only: the verifier asks for POW_BITS. */
  readonly powBits?: number;
}

export interface BuiltItem {
  readonly id: string;
  /** The binary data item, as Turbo takes it. */
  readonly bytes: Uint8Array;
}

export type BuildDeposit = (request: BuildRequest) => Promise<BuiltItem>;

/** What the worker answers. */
export type BuildReply = { readonly ok: true; readonly id: string; readonly bytes: Uint8Array } | { readonly ok: false; readonly message: string };

const ED25519 = { name: 'Ed25519' } as const;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isKind = (value: unknown): value is DepositKind => typeof value === 'string' && (DEPOSIT_KINDS as readonly string[]).includes(value);

export function isBuildRequest(value: unknown): value is BuildRequest {
  if (!isObject(value)) return false;
  const { kind, text, network, powBits } = value;
  const bits = powBits === undefined || (typeof powBits === 'number' && Number.isInteger(powBits) && powBits >= 0);
  return isKind(kind) && typeof text === 'string' && typeof network === 'string' && isNetwork(network) && bits;
}

export function readReply(value: unknown): BuildReply {
  if (isObject(value) && value.ok === true && typeof value.id === 'string' && value.bytes instanceof Uint8Array) return { ok: true, id: value.id, bytes: value.bytes };
  if (isObject(value) && value.ok === false && typeof value.message === 'string') return { ok: false, message: value.message };
  return { ok: false, message: 'The proof of work sent an unreadable answer.' };
}

function contentOf(request: BuildRequest): DepositContent {
  if (request.kind === 'link') {
    const link = parseLink(request.text);
    if (!link.ok) throw new Error(`This wallet link does not parse (${link.error.code}).`);
    return { kind: 'link', link: link.value };
  }
  const replay = parseReplay(request.text);
  if (!replay.ok) throw new Error(`This run does not parse (${replay.error.code}).`);
  return { kind: 'replay', replay: replay.value };
}

// A key made for this one item owns it. The guest key never leaves the identity record.
export async function buildItem(request: BuildRequest, subtle: SubtleCrypto = crypto.subtle): Promise<BuiltItem> {
  const content = contentOf(request);
  const pair = (await subtle.generateKey(ED25519, false, ['sign', 'verify'])) as CryptoKeyPair;
  const publicKey = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const signer = webCryptoSigner(pair.privateKey, publicKey, subtle);
  const bits = request.powBits === undefined ? {} : { powBits: request.powBits };
  const item = await buildDeposit(content, { network: request.network, signer, subtle, ...bits });
  return { id: item.id, bytes: item.bytes };
}
