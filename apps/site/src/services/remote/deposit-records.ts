import { DEPOSIT_KINDS, type DepositKind } from '@baton/storage';
import type { KeyValueStorage } from '../local-store';

/** What this browser sent, or tried to send, to Arweave. Never the guest key: items own a key of their own. */
export const DEPOSITS_STORAGE_KEY = 'baton.deposits.v1';

/** A few days of runs. Past it, records go in the order `trimmed` sets. */
export const MAX_RECORDS = 200;

export interface DepositRecord {
  readonly kind: DepositKind;
  /** The id of the run or link in this browser's own store. */
  readonly localId: string;
  readonly day: number;
  /** The canonical text, kept until Turbo has the item, so a failed build can run again. */
  readonly text: string | null;
  readonly itemId: string | null;
  /** base64url of the signed item, kept until Turbo has it: a retry sends the very same bytes. */
  readonly bytes: string | null;
  readonly sent: boolean;
  /** Words for the player about the last attempt that failed, or null. */
  readonly error: string | null;
}

export interface DepositKey {
  readonly kind: DepositKind;
  readonly localId: string;
}

export interface DepositRecords {
  get(key: DepositKey): DepositRecord | null;
  put(record: DepositRecord): void;
  all(): readonly DepositRecord[];
}

export const keyText = (key: DepositKey): string => `${key.kind}:${key.localId}`;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is string | null => value === null || typeof value === 'string';
const isKind = (value: unknown): value is DepositKind => typeof value === 'string' && (DEPOSIT_KINDS as readonly string[]).includes(value);

function recordOf(value: unknown): DepositRecord | null {
  if (!isObject(value)) return null;
  const { kind, localId, day, text, itemId, bytes, sent, error } = value;
  const valid =
    isKind(kind) &&
    typeof localId === 'string' &&
    typeof day === 'number' &&
    Number.isSafeInteger(day) &&
    isText(text) &&
    isText(itemId) &&
    isText(bytes) &&
    typeof sent === 'boolean' &&
    isText(error);
  return valid ? { kind, localId, day, text, itemId, bytes, sent, error } : null;
}

// Storage is outside the program: what cannot be read is left out. These records only steer
// retries, so an unreadable one costs a retry at worst.
function decode(raw: string | null): readonly DepositRecord[] {
  if (raw === null) return [];
  try {
    const value: unknown = JSON.parse(raw);
    const list = isObject(value) ? value.records : undefined;
    return Array.isArray(list) ? list.flatMap((item: unknown) => recordOf(item) ?? []) : [];
  } catch {
    return [];
  }
}

// Past the limit, the oldest days go first, then the sent records of a day, then its oldest. A record
// of an open day that Turbo does not have yet never goes: it is the only way to send that item again.
function trimmed(records: readonly DepositRecord[], limit: number, isOpen: (day: number) => boolean): readonly DepositRecord[] {
  const pinned = (record: DepositRecord): boolean => !record.sent && isOpen(record.day);
  const keep = Math.max(limit, records.filter(pinned).length);
  if (records.length <= keep) return records;
  const byWorth = records
    .map((record, index) => ({ record, index }))
    .sort(
      (a, b) =>
        Number(pinned(b.record)) - Number(pinned(a.record)) ||
        b.record.day - a.record.day ||
        Number(a.record.sent) - Number(b.record.sent) ||
        b.index - a.index,
    );
  const dropped = new Set(byWorth.slice(keep).map((entry) => entry.index));
  return records.filter((_, index) => !dropped.has(index));
}

/** `isOpen`: whether a deposit for that day can still count, so its record must stay until it is sent. */
export function createDepositRecords(storage: KeyValueStorage, isOpen: (day: number) => boolean, limit: number = MAX_RECORDS): DepositRecords {
  // Kept for this tab only when the browser refuses to store the records.
  let unsaved: readonly DepositRecord[] | null = null;
  const read = (): readonly DepositRecord[] => unsaved ?? decode(storage.getItem(DEPOSITS_STORAGE_KEY));
  const write = (records: readonly DepositRecord[]): void => {
    try {
      storage.setItem(DEPOSITS_STORAGE_KEY, JSON.stringify({ records }));
      unsaved = null;
    } catch {
      unsaved = records;
    }
  };
  return {
    get: (key) => read().find((record) => keyText(record) === keyText(key)) ?? null,
    put(record) {
      const others = read().filter((existing) => keyText(existing) !== keyText(record));
      write(trimmed([...others, record], limit, isOpen));
    },
    all: read,
  };
}
