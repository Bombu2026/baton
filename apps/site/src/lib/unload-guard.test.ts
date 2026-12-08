import { describe, expect, test } from 'bun:test';
import { guardUnload } from './unload-guard';

const leave = (target: EventTarget): boolean => {
  const event = new Event('beforeunload', { cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('the warning before the page closes', () => {
  test('asks the browser to warn while something is on its way, and only then', () => {
    const page = new EventTarget();
    let busy = true;
    guardUnload(page, () => busy);

    expect(leave(page)).toBe(true);
    busy = false;
    expect(leave(page)).toBe(false);
  });

  test('stops warning once removed', () => {
    const page = new EventTarget();
    const stop = guardUnload(page, () => true);

    stop();

    expect(leave(page)).toBe(false);
  });
});
