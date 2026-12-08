import type { GameDefinition } from "../src/core/game";

export interface ProbeState {
  readonly tick: number;
  readonly seen: number;
  readonly trace: number;
}

export function probeGame(overAt: number, overrides: Partial<GameDefinition<ProbeState>> = {}): GameDefinition<ProbeState> {
  return {
    id: "probe",
    version: 1,
    tickRate: 60,
    maxTicks: 100,
    maxScore: 1000,
    minEventGapTicks: 2,
    maxEvents: 5,
    init: () => ({ tick: 0, seen: 0, trace: 0 }),
    step: (state, events) => ({
      tick: state.tick + 1,
      seen: state.seen + events.length,
      trace: events.reduce((sum, e) => (sum + Math.imul(e.code + e.x + e.y, state.tick + 1)) | 0, state.trace),
    }),
    isOver: (state) => state.tick >= overAt,
    score: (state) => state.seen,
    serialize: (state) => Int32Array.of(state.tick, state.seen, state.trace),
    ...overrides,
  };
}
