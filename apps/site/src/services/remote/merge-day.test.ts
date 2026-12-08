import { describe, expect, test } from 'bun:test';
import type { SourcedLink, SourcedReplay } from '@baton/storage';
import type { RemoteDay } from './day-reader';
import { LOCAL_HEIGHT_BASE, mergeDay } from './merge-day';

const ARWEAVE_ID = 'A'.repeat(43);
const OTHER_ID = 'B'.repeat(43);

const replay = (id: string, height: number, text: string): SourcedReplay => ({ id, height, replay: text });
const link = (id: string, height: number, text: string): SourcedLink => ({ id, height, link: text });
const remote = (replays: readonly SourcedReplay[], links: readonly SourcedLink[] = []): RemoteDay => ({ replays, links, saturated: false, complete: true, gateways: [] });

describe('merging a day from Arweave with the runs of this browser', () => {
  test('a run in a block and in this browser counts once, at its block, under its local id', () => {
    const merged = mergeDay(remote([replay(ARWEAVE_ID, 1_700_000, 'run-1')]), [replay('0123456789abcdef', 3, 'run-1')], []);

    expect(merged.replays).toEqual([replay(ARWEAVE_ID, 1_700_000, 'run-1')]);
    expect(merged.localIds.get(ARWEAVE_ID)).toBe('0123456789abcdef');
  });

  test('a run of this browser not in a block yet comes after every block', () => {
    const merged = mergeDay(remote([replay(OTHER_ID, 1_700_000, 'run-2')]), [replay('0123456789abcdef', 3, 'run-1')], []);

    expect(merged.replays).toEqual([replay(OTHER_ID, 1_700_000, 'run-2'), replay('0123456789abcdef', LOCAL_HEIGHT_BASE + 3, 'run-1')]);
    expect(merged.localIds.size).toBe(0);
    expect(Number.isSafeInteger(LOCAL_HEIGHT_BASE * 2)).toBe(true);
  });

  test('a wallet link not in a block yet comes after the links on Arweave', () => {
    const merged = mergeDay(remote([], [link(ARWEAVE_ID, 1_700_000, 'link-1')]), [], [link('fedcba9876543210', 0, 'link-1'), link('0011223344556677', 1, 'link-2')]);

    expect(merged.links).toEqual([link(ARWEAVE_ID, 1_700_000, 'link-1'), link('0011223344556677', LOCAL_HEIGHT_BASE + 1, 'link-2')]);
  });

  test('a deposit of this browser that did not go is set apart, unless a gateway lists it', () => {
    const local = [replay('0123456789abcdef', 3, 'run-1'), replay('fedcba9876543210', 4, 'run-2')];
    const merged = mergeDay(remote([replay(ARWEAVE_ID, 1_700_000, 'run-1')]), local, [link('0011223344556677', 1, 'link-1')], () => false);

    expect(merged.replays).toEqual([replay(ARWEAVE_ID, 1_700_000, 'run-1')]);
    expect(merged.links).toEqual([]);
    expect(merged.unpublished).toEqual([replay('fedcba9876543210', 4, 'run-2')]);
    expect(merged.localIds.get(ARWEAVE_ID)).toBe('0123456789abcdef');
  });
});
