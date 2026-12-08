import { describe, expect, test } from 'bun:test';
import { createMemoryStorage } from '../local-store';
import { DAY } from '../test-support';
import { createDepositRecords, type DepositRecord } from './deposit-records';

const LIMIT = 3;
const isToday = (day: number): boolean => day === DAY;

const record = (localId: string, day: number, sent: boolean): DepositRecord => ({
  kind: 'replay',
  localId,
  day,
  text: sent ? null : `run ${localId}`,
  itemId: null,
  bytes: null,
  sent,
  error: null,
});

const ids = (records: readonly DepositRecord[]): readonly string[] => records.map((entry) => entry.localId);

describe('the deposit records of this browser', () => {
  test('past the limit, the oldest sent record of the day goes, never the new one', () => {
    const records = createDepositRecords(createMemoryStorage(), isToday, LIMIT);
    for (const id of ['a', 'b', 'c']) records.put(record(id, DAY, true));

    records.put(record('d', DAY, false));

    expect(ids(records.all())).toEqual(['b', 'c', 'd']);
  });

  test('past the limit, older days go first', () => {
    const records = createDepositRecords(createMemoryStorage(), isToday, LIMIT);
    records.put(record('old', DAY - 1, false));
    for (const id of ['a', 'b']) records.put(record(id, DAY, true));

    records.put(record('c', DAY, true));

    expect(ids(records.all())).toEqual(['a', 'b', 'c']);
  });

  test('never drops a record of an open day that Turbo does not have yet, even past the limit', () => {
    const records = createDepositRecords(createMemoryStorage(), isToday, LIMIT);
    for (const id of ['a', 'b', 'c', 'd']) records.put(record(id, DAY, false));

    expect(ids(records.all())).toEqual(['a', 'b', 'c', 'd']);
  });

  test('an updated record counts as the newest', () => {
    const records = createDepositRecords(createMemoryStorage(), isToday, LIMIT);
    for (const id of ['a', 'b', 'c']) records.put(record(id, DAY, false));

    records.put(record('a', DAY, true));

    expect(ids(records.all())).toEqual(['b', 'c', 'a']);
    expect(records.get({ kind: 'replay', localId: 'a' })?.sent).toBe(true);
  });
});
