import { describe, expect, test } from 'bun:test';
import { canStart, holdsScroll, spaceStarts, type KeyPress } from './keys';

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({ key, repeat: false, modified: false, typing: false, ...extra });

describe('the game frame and the keyboard', () => {
  test('Space during a run never starts another one: the run belongs to the game', () => {
    expect(spaceStarts('playing', press(' '))).toBe(false);
    expect(canStart('playing', 10_000, 0)).toBe(false);
  });

  test('Space starts a run from the invitation and from the result', () => {
    expect(spaceStarts('ready', press(' '))).toBe(true);
    expect(spaceStarts('result', press(' '))).toBe(true);
    expect(canStart('ready', 0, 0)).toBe(true);
  });

  test('a held, modified or typed Space starts nothing, nor does the loading frame', () => {
    expect(spaceStarts('ready', press(' ', { repeat: true }))).toBe(false);
    expect(spaceStarts('ready', press(' ', { modified: true }))).toBe(false);
    expect(spaceStarts('result', press(' ', { typing: true }))).toBe(false);
    expect(spaceStarts('ready', press('Enter'))).toBe(false);
    expect(spaceStarts('idle', press(' '))).toBe(false);
    expect(canStart('idle', 0, 0)).toBe(false);
  });

  test('the result waits for its guard before a press can start the next run', () => {
    expect(canStart('result', 699, 700)).toBe(false);
    expect(canStart('result', 700, 700)).toBe(true);
  });

  test('during a run, Space and the arrows do not scroll the page; outside a run they do', () => {
    for (const key of [' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageDown']) {
      expect(holdsScroll('playing', press(key))).toBe(true);
      expect(holdsScroll('ready', press(key))).toBe(false);
    }
    expect(holdsScroll('playing', press('Tab'))).toBe(false);
    expect(holdsScroll('playing', press('ArrowDown', { typing: true }))).toBe(false);
  });
});
