import { base64UrlDecode, base64UrlEncode } from '@baton/engine';
import type { DepositKind, Network } from '@baton/storage';
import type { KeyValueStorage } from '../local-store';
import type { Publisher, PublishState } from '../types';
import type { BuildDeposit, BuiltItem } from './deposit-build';
import { createDepositRecords, keyText, type DepositKey, type DepositRecord } from './deposit-records';
import type { SendOutcome } from './turbo-send';

export { DEPOSITS_STORAGE_KEY } from './deposit-records';

// Sends each daily run and wallet link this browser files to Arweave, through Turbo. The deposit is
// kept before the proof of work starts, so a tab closed during the work leaves it to the next visit.
// The item is built once and kept until Turbo has it: a retry, in this visit or the next, sends the same bytes.

export interface PublisherDeps {
  readonly network: Network;
  readonly storage: KeyValueStorage;
  readonly build: BuildDeposit;
  readonly send: (item: BuiltItem) => Promise<SendOutcome>;
  /** Whether this browser can sign an item: Ed25519 in Web Crypto. Asked once. */
  readonly canSign: () => Promise<boolean>;
  /** Whether a deposit for `day` can still count: before the day's cutoff. */
  readonly isOpen: (day: number) => boolean;
  /** Tests only: the verifier asks for POW_BITS. */
  readonly powBits?: number;
}

export interface DepositPublisher extends Publisher {
  /** Idempotent: a run or link already sent, or on its way, is left alone. */
  publish(kind: DepositKind, localId: string, day: number, text: string): void;
  /** True once Turbo has the item, or while it is on its way. False after a failure, until it goes again. */
  published(kind: DepositKind, localId: string): boolean;
  /** Sends again what an earlier visit could not send, for the days still open. */
  resume(): void;
  /** Resolves once nothing is on its way. */
  idle(): Promise<void>;
}

const NONE: PublishState = Object.freeze({ kind: 'none' });
const WORKING: PublishState = Object.freeze({ kind: 'working' });
const SENT: PublishState = Object.freeze({ kind: 'sent' });
const NOT_SENT = 'Not sent yet.';
const BAD_COPY = 'The kept copy is unreadable.';

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The publisher of a network without a pot: nothing ever leaves the browser. */
export const OFF_PUBLISHER: Publisher = Object.freeze({
  enabled: false,
  runState: () => NONE,
  busy: () => false,
  retry: () => undefined,
  subscribe: () => () => undefined,
});

export function createPublisher(deps: PublisherDeps): DepositPublisher {
  const records = createDepositRecords(deps.storage, deps.isOpen);
  const working = new Set<string>();
  const listeners = new Set<() => void>();
  let running: readonly Promise<void>[] = [];
  let signing: Promise<boolean> | null = null;

  const canSign = (): Promise<boolean> => (signing ??= deps.canSign().catch(() => false));
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const powBits = deps.powBits === undefined ? {} : { powBits: deps.powBits };

  async function built(record: DepositRecord): Promise<DepositRecord> {
    if (record.bytes !== null && record.itemId !== null) return record;
    if (record.text === null) throw new Error(BAD_COPY);
    const item = await deps.build({ kind: record.kind, text: record.text, network: deps.network, ...powBits });
    const next = { ...record, itemId: item.id, bytes: base64UrlEncode(item.bytes), error: null };
    records.put(next);
    return next;
  }

  async function attempt(start: DepositRecord): Promise<void> {
    if (!(await canSign())) return;
    const kept = records.get(start);
    if (kept?.sent === true) return;
    if (kept === null) records.put(start);
    let record = kept ?? start;
    try {
      record = await built(record);
      const bytes = base64UrlDecode(record.bytes ?? '');
      if (!bytes.ok || record.itemId === null) throw new Error(BAD_COPY);
      const outcome = await deps.send({ id: record.itemId, bytes: bytes.value });
      record = outcome.ok ? { ...record, sent: true, text: null, bytes: null, error: null } : { ...record, error: outcome.message };
    } catch (error: unknown) {
      record = { ...record, error: messageOf(error) };
    }
    records.put(record);
  }

  function start(record: DepositRecord): void {
    const key = keyText(record);
    if (working.has(key)) return;
    working.add(key);
    notify();
    const run = attempt(record).finally(() => {
      working.delete(key);
      running = running.filter((other) => other !== run);
      notify();
    });
    running = [...running, run];
  }

  const isWorking = (key: DepositKey): boolean => working.has(keyText(key));
  const runKey = (runId: string): DepositKey => ({ kind: 'replay', localId: runId });
  const dayLinks = (day: number): readonly DepositRecord[] => records.all().filter((record) => record.kind === 'link' && record.day === day);

  function runState(runId: string): PublishState {
    const run = records.get(runKey(runId));
    if (isWorking(runKey(runId))) return WORKING;
    if (run === null) return NONE;
    const parts = [run, ...dayLinks(run.day)];
    if (parts.some(isWorking)) return WORKING;
    const stuck = parts.find((part) => !part.sent);
    return stuck === undefined ? SENT : { kind: 'failed', message: stuck.error ?? NOT_SENT };
  }

  return {
    enabled: true,
    runState,
    busy: () => working.size > 0,
    retry(runId) {
      const run = records.get(runKey(runId));
      if (run === null) return;
      for (const part of [run, ...dayLinks(run.day)]) if (!part.sent) start(part);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(kind, localId, day, text) {
      start({ kind, localId, day, text, itemId: null, bytes: null, sent: false, error: null });
    },
    published(kind, localId) {
      const key = { kind, localId };
      return isWorking(key) || records.get(key)?.sent === true;
    },
    resume() {
      for (const record of records.all()) if (!record.sent && deps.isOpen(record.day)) start(record);
    },
    async idle() {
      while (running.length > 0) await Promise.all(running);
    },
  };
}
