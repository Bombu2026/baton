import { ease as curves, type Ease } from "./ease";

export interface TweenSpec {
  readonly from: number;
  readonly to: number;
  readonly durationMs: number;
  readonly delayMs?: number;
  /** Defaults to ease.outCubic. */
  readonly ease?: Ease;
  readonly onUpdate: (value: number) => void;
  readonly onComplete?: () => void;
}

export interface TweenScheduler {
  /** Starts at the scheduler's current display time. Returns an id for cancel(). */
  add(spec: TweenSpec): number;
  cancel(id: number): boolean;
  /** Drives every tween to the given display time. A clock that goes backwards is ignored. */
  update(nowMs: number): void;
  clear(): void;
  readonly active: number;
  readonly nowMs: number;
}

interface Running {
  readonly id: number;
  readonly spec: TweenSpec;
  readonly startMs: number;
  cancelled: boolean;
}

// Returns true while the tween still has time to run.
function drive(tween: Running, nowMs: number): boolean {
  const { spec } = tween;
  const elapsed = nowMs - tween.startMs - (spec.delayMs ?? 0);
  if (elapsed < 0) return true;
  const duration = Math.max(0, spec.durationMs);
  const t = duration === 0 ? 1 : Math.min(1, elapsed / duration);
  const curve = spec.ease ?? curves.outCubic;
  spec.onUpdate(spec.from + (spec.to - spec.from) * curve(t));
  if (t < 1) return true;
  spec.onComplete?.();
  return false;
}

export function createTweens(startMs = 0): TweenScheduler {
  const list: Running[] = [];
  let now = startMs;
  let nextId = 1;
  return {
    add(spec) {
      const id = nextId++;
      list.push({ id, spec, startMs: now, cancelled: false });
      return id;
    },
    cancel(id) {
      const tween = list.find((t) => t.id === id && !t.cancelled);
      if (tween === undefined) return false;
      tween.cancelled = true;
      return true;
    },
    update(nowMs) {
      if (Number.isFinite(nowMs)) now = Math.max(now, nowMs);
      const count = list.length;
      let write = 0;
      for (let read = 0; read < count; read++) {
        const tween = list[read]!;
        if (!tween.cancelled && drive(tween, now)) list[write++] = tween;
      }
      // Tweens added from a callback sit after `count`; keep them for the next update.
      for (let read = count; read < list.length; read++) list[write++] = list[read]!;
      list.length = write;
    },
    clear() {
      list.length = 0;
    },
    get active() {
      let n = 0;
      for (const tween of list) if (!tween.cancelled) n++;
      return n;
    },
    get nowMs() {
      return now;
    },
  };
}
