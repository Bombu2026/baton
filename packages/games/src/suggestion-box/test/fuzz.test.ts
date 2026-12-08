import { describe, expect, test } from "bun:test";
import { encodeInputs, MAX_COORD, MIN_COORD, simulate, type InputEvent } from "@baton/engine";
import { perfectThrow } from "../bot";
import { AIM_MAX, POWER_MAX } from "../rules-physics";
import { currentCouple, PHASE_AIM, suggestionBoxGame as game } from "../rules";
import { draws, seedFor, type Draws } from "./helpers";

const GAMES = 2000;

function endTick(seed: Uint8Array, events: readonly InputEvent[]): number {
  let s = game.init(seed);
  let next = 0;
  while (!game.isOver(s) && s.tick < game.maxTicks) {
    const start = next;
    while (next < events.length && events[next]!.tick === s.tick) next++;
    s = game.step(s, events.slice(start, next));
  }
  return s.tick;
}

function wildEvents(seed: Uint8Array, d: Draws): InputEvent[] {
  const events: InputEvent[] = [];
  for (let tick = d.next(60); tick < game.maxTicks && events.length < game.maxEvents; ) {
    const narrow = d.next(2) === 0;
    const x = narrow ? d.between(-AIM_MAX - 20, AIM_MAX + 20) : d.between(MIN_COORD, MAX_COORD);
    const y = narrow ? d.between(-20, POWER_MAX + 20) : d.between(MIN_COORD, MAX_COORD);
    events.push({ tick, code: d.next(4), x, y });
    tick += game.minEventGapTicks + d.next(400);
  }
  const end = endTick(seed, events);
  return events.filter((e) => e.tick < end);
}

function nearPerfectEvents(seed: Uint8Array, d: Draws): InputEvent[] {
  const events: InputEvent[] = [];
  let s = game.init(seed);
  let nextAt = d.next(40);
  while (!game.isOver(s)) {
    let tickEvents: InputEvent[] = [];
    const gapOk = events.length === 0 || s.tick - events[events.length - 1]!.tick >= game.minEventGapTicks;
    if (s.tick >= nextAt && gapOk && events.length < game.maxEvents) {
      const aim = s.phase === PHASE_AIM ? perfectThrow(currentCouple(s)) : { aim: d.between(-AIM_MAX, AIM_MAX), power: d.next(POWER_MAX + 1) };
      tickEvents = [{ tick: s.tick, code: 1, x: aim.aim + d.between(-6, 6), y: aim.power + d.between(-6, 6) }];
      events.push(...tickEvents);
      nextAt = s.tick + game.minEventGapTicks + d.next(90);
    }
    s = game.step(s, tickEvents);
  }
  return events;
}

describe("input fuzz", () => {
  test(
    `no input sequence beats maxScore and every game ends, over ${GAMES} games`,
    () => {
      const d = draws("fuzz");
      let best = 0;
      let biggest = 0;
      for (let i = 0; i < GAMES; i++) {
        const seed = seedFor(`fuzz/${i}`);
        const events = i % 2 === 0 ? wildEvents(seed, d) : nearPerfectEvents(seed, d);
        const result = simulate(game, seed, events, game.maxTicks);
        if (!result.ok) throw new Error(`game ${i} rejected: ${result.error}`);
        expect(game.isOver(result.value.state)).toBe(true);
        expect(result.value.score).toBeLessThanOrEqual(game.maxScore);
        best = Math.max(best, result.value.score);
        biggest = Math.max(biggest, encodeInputs(events).length);
      }
      expect(best).toBeGreaterThan(30);
      expect(biggest).toBeLessThan(3800);
    },
    60_000,
  );
});
