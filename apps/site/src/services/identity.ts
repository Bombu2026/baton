import { base58Encode, base64UrlDecode, dayFromUnixSeconds, parsePubkey } from '@baton/engine';
import { ed25519Available, resolveLinks, signLink } from '@baton/verifier';
import { checkPubkey, PUBKEY_PROBLEM_MESSAGES } from '../lib/pubkey';
import { acceptsDailyRun } from './cutoff';
import { backupKeyOf, type KeyValueStorage, type LocalLinkStore } from './local-store';
import { GUEST_AS_WALLET, walletMessage } from './messages';
import { PRACTICE_PLAYER } from './practice';
import type { IdentityState, LinkOutcome } from './types';

/** Holds the guest key pair and the remembered wallet. The private key is read from here and nowhere else. */
export const IDENTITY_STORAGE_KEY = 'baton.identity.v1';

export interface IdentityDeps {
  readonly storage: KeyValueStorage;
  readonly links: LocalLinkStore;
  readonly appSalt: Uint8Array;
  readonly now: () => number;
  /** Web Crypto. Undefined or without Ed25519: simple mode. */
  readonly subtle: SubtleCrypto | undefined;
}

/** The key a run is played under, and whether a daily run under it may be filed. */
export interface PlayerKey {
  readonly key: string;
  readonly registered: boolean;
}

export interface Identity {
  state(): Promise<IdentityState>;
  /** Creates the guest key on first use. */
  player(): Promise<PlayerKey>;
  /** The key this browser plays under, without creating anything. Null before the first shift. */
  peek(): Promise<string | null>;
  link(address: string): Promise<LinkOutcome>;
  unlink(): Promise<IdentityState>;
  /** Links `day` to the remembered wallet if nothing links it yet. The wallet the day counts for, or null. */
  ensureToday(day: number): Promise<string | null>;
}

interface GuestJwk {
  readonly kty: 'OKP';
  readonly crv: 'Ed25519';
  readonly d: string;
  readonly x: string;
}

interface IdentityRecord {
  readonly key: GuestJwk | null;
  readonly wallet: string | null;
}

interface Guest {
  readonly key: string;
  readonly privateKey: CryptoKey;
  readonly subtle: SubtleCrypto;
}

const EMPTY: IdentityRecord = Object.freeze({ key: null, wallet: null });
const ED25519 = { name: 'Ed25519' } as const;
const KEY_CHARS = /^[A-Za-z0-9_-]{43}$/;
const MS_PER_SECOND = 1000;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const isGuestJwk = (v: unknown): v is GuestJwk =>
  isObject(v) && v.kty === 'OKP' && v.crv === 'Ed25519' && typeof v.d === 'string' && KEY_CHARS.test(v.d) && typeof v.x === 'string' && KEY_CHARS.test(v.x);

const isWallet = (v: unknown): v is string => typeof v === 'string' && parsePubkey(v).ok;

// Null when the text is there but unreadable.
function decode(text: string | null): IdentityRecord | null {
  if (text === null) return EMPTY;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value)) return null;
  const { key, wallet } = value;
  if ((key !== null && !isGuestJwk(key)) || (wallet !== null && !isWallet(wallet))) return null;
  return { key, wallet };
}

function guestKeyOf(jwk: GuestJwk): string | null {
  const bytes = base64UrlDecode(jwk.x);
  if (!bytes.ok) return null;
  const text = base58Encode(bytes.value);
  return parsePubkey(text).ok ? text : null;
}

function walletFrom(address: string, guest: string | null): string {
  const shape = checkPubkey(address);
  if (!shape.ok) throw new Error(PUBKEY_PROBLEM_MESSAGES[shape.problem]);
  const key = parsePubkey(shape.value);
  if (!key.ok) throw new Error(walletMessage(key.error));
  if (shape.value === guest) throw new Error(GUEST_AS_WALLET);
  return shape.value;
}

// Web Crypto is a system boundary: a browser without Ed25519 throws, and that means simple mode.
async function importGuest(subtle: SubtleCrypto, jwk: GuestJwk): Promise<Guest | null> {
  const key = guestKeyOf(jwk);
  if (key === null) return null;
  try {
    const privateKey = await subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, d: jwk.d, x: jwk.x }, ED25519, false, ['sign']);
    return { key, privateKey, subtle };
  } catch {
    return null;
  }
}

async function generateJwk(subtle: SubtleCrypto): Promise<GuestJwk | null> {
  try {
    const pair = (await subtle.generateKey(ED25519, true, ['sign', 'verify'])) as CryptoKeyPair;
    const { d, x } = await subtle.exportKey('jwk', pair.privateKey);
    const jwk = { kty: 'OKP', crv: 'Ed25519', d, x };
    return isGuestJwk(jwk) ? jwk : null;
  } catch {
    return null;
  }
}

export function createIdentity(deps: IdentityDeps): Identity {
  const { storage } = deps;
  // Kept for this tab only when the browser refuses to store the record.
  let unsaved: IdentityRecord | null = null;
  let loading: Promise<Guest | null> | null = null;

  const read = (): IdentityRecord => unsaved ?? decode(storage.getItem(IDENTITY_STORAGE_KEY)) ?? EMPTY;
  const write = (record: IdentityRecord): void => {
    try {
      storage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(record));
      unsaved = null;
    } catch {
      unsaved = record;
    }
  };
  const today = (): number => dayFromUnixSeconds(deps.now() / MS_PER_SECOND);

  // An unreadable record is copied aside, unless an earlier copy is already there, then replaced.
  function setAsideDamage(): void {
    const raw = storage.getItem(IDENTITY_STORAGE_KEY);
    if (raw === null || decode(raw) !== null) return;
    const backupKey = backupKeyOf(IDENTITY_STORAGE_KEY);
    try {
      if (storage.getItem(backupKey) === null) storage.setItem(backupKey, raw);
    } catch {
      // A full storage cannot keep the copy either; the unreadable record is replaced all the same.
    }
    write(EMPTY);
  }

  async function createGuest(subtle: SubtleCrypto): Promise<Guest | null> {
    const jwk = await generateJwk(subtle);
    if (jwk === null) return null;
    // Another tab may have created one meanwhile: theirs stands, so both tabs play as one guest.
    const current = read();
    const theirs = current.key === null ? null : await importGuest(subtle, current.key);
    if (theirs !== null) return theirs;
    write({ ...current, key: jwk });
    return importGuest(subtle, jwk);
  }

  async function load(): Promise<Guest | null> {
    setAsideDamage();
    const subtle = deps.subtle;
    if (subtle === undefined || !(await ed25519Available(subtle))) return null;
    const stored = read().key;
    const existing = stored === null ? null : await importGuest(subtle, stored);
    return existing ?? createGuest(subtle);
  }

  const guest = (): Promise<Guest | null> => (loading ??= load());

  async function linkedWallet(g: Guest, day: number): Promise<string | null> {
    const { wallets } = await resolveLinks(await deps.links.list(day), { day, appSalt: deps.appSalt, subtle: g.subtle });
    return wallets.get(g.key) ?? null;
  }

  async function fileLink(g: Guest, wallet: string, day: number): Promise<void> {
    const link = await signLink(g.privateKey, { guest: g.key, wallet, day }, { appSalt: deps.appSalt, subtle: g.subtle });
    await deps.links.file(link);
  }

  async function ensureToday(day: number): Promise<string | null> {
    const g = await guest();
    if (g === null) return null;
    const current = await linkedWallet(g, day);
    const wallet = read().wallet;
    if (current !== null || wallet === null || !acceptsDailyRun(day, deps.now())) return current;
    // Automatic: a refusal leaves the day unlinked, which the state shows as `today: null`.
    try {
      await fileLink(g, wallet, day);
      return wallet;
    } catch {
      return null;
    }
  }

  async function state(): Promise<IdentityState> {
    const g = await guest();
    if (g === null) return { kind: 'simple', wallet: read().wallet };
    const linkedToday = await ensureToday(today());
    const wallet = read().wallet;
    return wallet === null ? { kind: 'guest', guest: g.key, today: linkedToday } : { kind: 'linked', guest: g.key, wallet, today: linkedToday };
  }

  async function link(address: string): Promise<LinkOutcome> {
    const g = await guest();
    const wallet = walletFrom(address, g?.key ?? null);
    if (g === null) {
      write({ ...read(), wallet });
      return { wallet, scope: 'next-runs', state: await state() };
    }
    const day = today();
    const current = await linkedWallet(g, day);
    const open = acceptsDailyRun(day, deps.now());
    if (current === null && open) await fileLink(g, wallet, day);
    write({ ...read(), wallet });
    const counts = current === wallet || (current === null && open);
    return { wallet, scope: counts ? 'today' : 'tomorrow', state: await state() };
  }

  return {
    state,
    link,
    ensureToday,
    async player() {
      const g = await guest();
      if (g !== null) return { key: g.key, registered: true };
      const wallet = read().wallet;
      return wallet === null ? { key: PRACTICE_PLAYER, registered: false } : { key: wallet, registered: true };
    },
    async peek() {
      const { key, wallet } = read();
      return key === null ? wallet : guestKeyOf(key);
    },
    async unlink() {
      write({ ...read(), wallet: null });
      return state();
    },
  };
}
