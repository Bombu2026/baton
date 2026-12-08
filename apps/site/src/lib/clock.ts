const SECOND_MS = 1000;

/** Calls `tick` now, then on every wall-clock second. Returns a stop function. */
export function everySecond(tick: (nowMs: number) => void): () => void {
  let handle = 0;
  const run = (): void => {
    const now = Date.now();
    tick(now);
    handle = window.setTimeout(run, SECOND_MS - (now % SECOND_MS));
  };
  run();
  return () => window.clearTimeout(handle);
}
