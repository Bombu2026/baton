import { describe, expect, test } from 'bun:test';
import { boardNote } from './board-panel';
import { publishText } from './publish-line';

describe('publishText', () => {
  test('says nothing when nothing goes out', () => {
    expect(publishText({ kind: 'none' })).toBeNull();
  });

  test('reads each step of the way to Arweave in a few words', () => {
    expect(publishText({ kind: 'working' })).toBe('Publishing to Arweave…');
    expect(publishText({ kind: 'sent' })).toBe('Published to Arweave.');
    expect(publishText({ kind: 'failed', message: 'Arweave did not answer.' })).toBe('Not published. Arweave did not answer.');
  });
});

describe('boardNote', () => {
  test('says where the scores come from', () => {
    expect(boardNote('local', true)).toBe('Scores from this browser only, until publishing opens.');
    expect(boardNote('local', false)).toBeNull();
    expect(boardNote('arweave', false)).toBe('Scores from Arweave, replayed in your browser.');
    expect(boardNote('fallback', false)).toBe('Arweave did not answer. Scores from this browser only.');
  });

  test('says when the day was read in part, and when nobody can be paid', () => {
    expect(boardNote('partial', false)).toBe('Arweave answered in part. Some scores may be missing.');
    expect(boardNote('saturated', false)).toBe('Too many deposits on Arweave today. Nobody is paid: the pot rolls over.');
  });
});
