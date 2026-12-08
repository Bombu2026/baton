// Scripted runs for the render bench: which inputs to play, and which tick shows a given moment.
// Pure: the rules and the bots only, no DOM.

import { sha256, utf8, type InputEvent } from "@baton/engine";
import { noisyBot, planFlight, referenceBot } from "../bot";
import { helicopterMoneyGame as game, MARK_PENDING, PASS_POINTS, stepHeli, TAP, type HeliState } from "../rules";
import { CRASH_PARTITION, type CrashCause } from "../rules-world";

export type ScenarioName = "idle" | "perfect" | "late-start" | "noisy" | "partition" | "high" | "floor";

export interface Scenario {
  readonly events: readonly InputEvent[];
  /** states[t] is the state after t ticks. */
  readonly states: readonly HeliState[];
}

const tap = (tick: number): InputEvent => ({ tick, code: TAP, x: 0, y: 0 });

export function seedFor(label: string): Uint8Array {
  return sha256(utf8(`helicopter-money/bench/${label}`));
}

export function playOut(seed: Uint8Array, events: readonly InputEvent[], maxTicks = game.maxTicks): HeliState[] {
  const states: HeliState[] = [game.init(seed)];
  let next = 0;
  while (states.length - 1 < maxTicks && !game.isOver(states[states.length - 1]!)) {
    const tick = states.length - 1;
    const due: InputEvent[] = [];
    while (next < events.length && events[next]!.tick === tick) due.push(events[next++]!);
    states.push(stepHeli(states[states.length - 1]!, due));
  }
  return states;
}

function lateStart(seed: Uint8Array, waitTicks: number): readonly InputEvent[] {
  let state = game.init(seed);
  for (let i = 0; i < waitTicks; i++) state = stepHeli(state, []);
  return planFlight(state) ?? [];
}

// Plays the reference flight until `cut`, then stops tapping (falls) or taps every `every` ticks (climbs).
function cutFlight(seed: Uint8Array, cut: number, every: number | null): readonly InputEvent[] {
  const kept = referenceBot(seed).events.filter((e) => e.tick < cut);
  if (every === null) return kept;
  const extra: InputEvent[] = [];
  const last = kept[kept.length - 1]?.tick ?? 0;
  for (let t = Math.max(cut, last + every); t < cut + 600; t += every) extra.push(tap(t));
  return [...kept, ...extra];
}

function findCut(seed: Uint8Array, from: number, every: number | null, wanted: CrashCause): readonly InputEvent[] {
  for (let cut = from; cut < from + 400; cut += 3) {
    const events = cutFlight(seed, cut, every);
    const states = playOut(seed, events);
    if (states[states.length - 1]!.crashCause === wanted) return events;
  }
  return cutFlight(seed, from, every);
}

export function buildScenario(name: ScenarioName, seed: Uint8Array): Scenario {
  const events = ((): readonly InputEvent[] => {
    switch (name) {
      case "idle":
        return [];
      case "perfect":
        return referenceBot(seed).events;
      case "late-start":
        return lateStart(seed, 70);
      case "noisy":
        return noisyBot(seed, seedFor("noisy-bot"), 4).events;
      case "partition":
        return findCut(seed, 1500, null, CRASH_PARTITION);
      case "high":
        return findCut(seed, 1300, 9, CRASH_PARTITION);
      case "floor":
        return cutFlight(seed, 140, null);
    }
  })();
  return { events, states: playOut(seed, events) };
}

export type MomentName = "tick" | "tap" | "pass" | "plain" | "centered" | "sample" | "end";

/** Tick at which a moment happens, or null. `nth` counts from 1. */
export function momentTick(s: Scenario, moment: MomentName, nth: number, value: number): number | null {
  const st = s.states;
  const find = (hit: (prev: HeliState, next: HeliState) => boolean): number | null => {
    let seen = 0;
    for (let t = 1; t < st.length; t++) if (hit(st[t - 1]!, st[t]!) && ++seen === nth) return t;
    return null;
  };
  switch (moment) {
    case "tick":
      return value;
    case "tap":
      return find((a, b) => b.taps > a.taps);
    case "pass":
      return find((a, b) => b.passes > a.passes);
    case "plain":
      return find((a, b) => b.passes > a.passes && b.lastPassPoints === PASS_POINTS);
    case "centered":
      return find((a, b) => b.passes > a.passes && b.lastPassPoints > PASS_POINTS);
    case "sample":
      return find((a, b) => a.centerMark === MARK_PENDING && b.centerMark !== MARK_PENDING);
    case "end":
      return st.length - 1;
  }
}
