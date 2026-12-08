import { serializeLink, serializeReplay, sha256, toHex, utf8, type Replay, type WalletLink } from '@baton/engine';
import type { ReplayStore, StoredLink, StoredReplay } from '@baton/verifier';

/** The part of `Storage` the store needs. `window.localStorage` fits; tests pass a Map-backed fake. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface LocalStoreLimits {
  readonly maxRuns: number;
  readonly maxChars: number;
}

export interface FileReceipt {
  readonly stored: StoredReplay;
  /** The key holding a copy of the damaged storage this filing replaced, or null when nothing was damaged. */
  readonly recovered: string | null;
}

export interface LinkReceipt {
  readonly stored: StoredLink;
  readonly recovered: string | null;
}

export interface LocalReplayStore extends ReplayStore {
  latest(): Promise<StoredReplay | null>;
  /** Like `publish`, and says whether damaged storage had to be copied aside first. */
  file(replay: Replay): Promise<FileReceipt>;
}

/** The wallet links signed in this browser, kept like the runs and listed by day. */
export interface LocalLinkStore {
  file(link: WalletLink): Promise<LinkReceipt>;
  list(day: number): Promise<readonly StoredLink[]>;
}

export const REPLAYS_STORAGE_KEY = 'baton.replays.v1';
export const PRACTICE_STORAGE_KEY = 'baton.practice.v1';
export const LINKS_STORAGE_KEY = 'baton.links.v1';
export const RUN_ID_HEX_CHARS = 16;
// localStorage holds about five million UTF-16 units per origin. Daily and practice runs keep well under it.
export const DEFAULT_LIMITS: LocalStoreLimits = Object.freeze({ maxRuns: 300, maxChars: 1_500_000 });
// One link per guest key and day, a few hundred characters each.
export const LINK_LIMITS: LocalStoreLimits = Object.freeze({ maxRuns: 400, maxChars: 200_000 });

export const backupKeyOf = (key: string): string => `${key}.backup`;

// What one storage key holds: runs under `runs` with their text in `replay`, links under `links` in `link`.
interface Layout {
  readonly list: 'runs' | 'links';
  readonly text: 'replay' | 'link';
  /** What the player reads when the browser refuses: "the run", "the wallet link". */
  readonly noun: string;
}

const RUNS: Layout = { list: 'runs', text: 'replay', noun: 'run' };
const LINKS: Layout = { list: 'links', text: 'link', noun: 'wallet link' };

interface Deposit {
  readonly id: string;
  readonly height: number;
  readonly day: number;
  readonly text: string;
}

interface Snapshot {
  readonly next: number;
  readonly deposits: readonly Deposit[];
}

interface Decoded {
  readonly snapshot: Snapshot;
  /** True when the stored text held something this store could not read in full. */
  readonly damaged: boolean;
}

const EMPTY: Snapshot = Object.freeze({ next: 0, deposits: Object.freeze([]) });
const ID_PATTERN = new RegExp(`^[0-9a-f]{${RUN_ID_HEX_CHARS}}$`);
const MAX_DAY = 0xffffffff;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function depositOf(value: unknown, layout: Layout): Deposit | null {
  if (!isObject(value)) return null;
  const { id, height, day } = value;
  const text = value[layout.text];
  const valid = typeof id === 'string' && ID_PATTERN.test(id) && isCount(height) && isCount(day) && day <= MAX_DAY && typeof text === 'string';
  return valid ? { id, height, day, text } : null;
}

// Storage is outside the program: what cannot be read is left out, and the snapshot says so.
function decode(text: string | null, layout: Layout): Decoded {
  if (text === null) return { snapshot: EMPTY, damaged: false };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { snapshot: EMPTY, damaged: true };
  }
  const list = isObject(value) ? value[layout.list] : undefined;
  if (!isObject(value) || !Array.isArray(list)) return { snapshot: EMPTY, damaged: true };
  const deposits = list.flatMap((item: unknown) => depositOf(item, layout) ?? []);
  const floor = deposits.reduce((max, deposit) => Math.max(max, deposit.height + 1), 0);
  const next = isCount(value.next) ? Math.max(value.next, floor) : floor;
  return { snapshot: { next, deposits }, damaged: deposits.length !== list.length || !isCount(value.next) };
}

function encode(next: number, deposits: readonly Deposit[], layout: Layout): string {
  const records = deposits.map((d) => ({ id: d.id, height: d.height, day: d.day, [layout.text]: d.text }));
  return JSON.stringify({ next, [layout.list]: records });
}

const charCount = (deposits: readonly Deposit[]): number => deposits.reduce((sum, deposit) => sum + deposit.text.length, 0);

// Drops the oldest deposits first until the count and the size fit.
function trim(deposits: readonly Deposit[], limits: LocalStoreLimits): readonly Deposit[] {
  const sorted = [...deposits].sort((a, b) => a.height - b.height);
  let start = 0;
  let chars = charCount(sorted);
  while (sorted.length - start > 1 && (sorted.length - start > limits.maxRuns || chars > limits.maxChars)) {
    chars -= sorted[start]!.text.length;
    start++;
  }
  return sorted.slice(start);
}

const refused = (noun: string, error: unknown): Error => {
  const detail = error instanceof Error ? error.message : String(error);
  return new Error(`This browser refused to keep the ${noun} (${detail}). Free some site storage and play again.`);
};

export function runIdOf(replayText: string): string {
  return toHex(sha256(utf8(replayText))).slice(0, RUN_ID_HEX_CHARS);
}

interface DepositStore {
  file(text: string, day: number): { readonly deposit: Deposit; readonly recovered: string | null };
  list(day: number): readonly Deposit[];
  all(): readonly Deposit[];
}

function createDepositStore(storage: KeyValueStorage, limits: LocalStoreLimits, key: string, layout: Layout): DepositStore {
  const backupKey = backupKeyOf(key);
  const read = (): Snapshot => decode(storage.getItem(key), layout).snapshot;
  return {
    file(text, day) {
      const id = runIdOf(text);
      const raw = storage.getItem(key);
      const { snapshot, damaged } = decode(raw, layout);
      const existing = snapshot.deposits.find((deposit) => deposit.id === id);
      if (existing !== undefined) return { deposit: existing, recovered: null };
      // Damaged text is never written over in silence: it goes to the backup key first. An earlier
      // backup is never written over either, so filing stops until someone looks at it.
      const backup = damaged ? raw : null;
      const previous = backup === null ? null : storage.getItem(backupKey);
      if (previous !== null && previous !== backup) {
        throw new Error(`What this browser kept under "${key}" is unreadable and an earlier copy already sits under "${backupKey}". Nothing was overwritten.`);
      }
      const deposit: Deposit = { id, height: snapshot.next, day, text };
      try {
        if (backup !== null) storage.setItem(backupKey, backup);
        storage.setItem(key, encode(snapshot.next + 1, trim([...snapshot.deposits, deposit], limits), layout));
      } catch (error: unknown) {
        throw refused(layout.noun, error);
      }
      return { deposit, recovered: backup === null ? null : backupKey };
    },
    list: (day) => read().deposits.filter((deposit) => deposit.day === day),
    all: () => read().deposits,
  };
}

const toStoredReplay = (d: Deposit): StoredReplay => Object.freeze({ id: d.id, height: d.height, replay: d.text });
const toStoredLink = (d: Deposit): StoredLink => Object.freeze({ id: d.id, height: d.height, link: d.text });

export function createLocalReplayStore(
  storage: KeyValueStorage,
  limits: LocalStoreLimits = DEFAULT_LIMITS,
  key: string = REPLAYS_STORAGE_KEY,
): LocalReplayStore {
  const deposits = createDepositStore(storage, limits, key, RUNS);
  const file = async (replay: Replay): Promise<FileReceipt> => {
    const { deposit, recovered } = deposits.file(serializeReplay(replay), replay.day);
    return { stored: toStoredReplay(deposit), recovered };
  };
  return {
    file,
    publish: async (replay) => (await file(replay)).stored,
    list: async (day) => deposits.list(day).map(toStoredReplay),
    async latest(): Promise<StoredReplay | null> {
      const last = deposits.all().reduce<Deposit | null>((best, d) => (best === null || d.height > best.height ? d : best), null);
      return last === null ? null : toStoredReplay(last);
    },
  };
}

export function createLocalLinkStore(storage: KeyValueStorage, limits: LocalStoreLimits = LINK_LIMITS, key: string = LINKS_STORAGE_KEY): LocalLinkStore {
  const deposits = createDepositStore(storage, limits, key, LINKS);
  return {
    async file(link) {
      const { deposit, recovered } = deposits.file(serializeLink(link), link.day);
      return { stored: toStoredLink(deposit), recovered };
    },
    list: async (day) => deposits.list(day).map(toStoredLink),
  };
}

/** Map-backed storage for tests and for browsers that block localStorage. */
export function createMemoryStorage(): KeyValueStorage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, String(value));
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}
