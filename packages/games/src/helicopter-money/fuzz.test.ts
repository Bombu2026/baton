import { describe, expect, test } from "bun:test";
import { rngFromSeed, rngInt, simulate, stateHash, type InputEvent } from "@baton/engine";
import { referenceBot } from "./bot";
import { CENTER_BONUS, helicopterMoneyGame as game, MAX_SCORE, PASS_POINTS, PHASE_CRASHED, type HeliState } from "./rules";
import { CRASH_CEILING, CRASH_FLOOR, CRASH_PARTITION, WALL_COUNT } from "./rules-world";
import { playLoose, seedOf, trimToEnd } from "./test-support";

const GAMES = 2000;
const BASE_PLANS = 20;
const HEAVY_TIMEOUT_MS = 120_000;

type Draw = (bound: number) => number;

function drawer(label: string): Draw {
  let state = rngFromSeed(seedOf(label));
  return (bound) => {
    const draw = rngInt(state, bound);
    state = draw.state;
    return draw.value;
  };
}

function randomTaps(draw: Draw): InputEvent[] {
  const events: InputEvent[] = [];
  const spread = 1 + draw(40);
  for (let tick = draw(200); tick < game.maxTicks && events.length < game.maxEvents; ) {
    events.push({ tick, code: draw(4), x: draw(721) - 360, y: draw(1281) - 640 });
    tick += game.minEventGapTicks + draw(spread);
  }
  return events;
}

function keepGaps(ticks: readonly number[]): InputEvent[] {
  const events: InputEvent[] = [];
  for (const tick of [...ticks].sort((a, b) => a - b)) {
    const last = events[events.length - 1];
    if (tick >= 0 && (last === undefined || tick - last.tick >= game.minEventGapTicks)) events.push({ tick, code: 1, x: 0, y: 0 });
  }
  return events;
}

// A reference plan with up to four slips: a tap dropped, moved by a few ticks, or added.
function perturbed(base: readonly InputEvent[], draw: Draw): InputEvent[] {
  let ticks = base.map((event) => event.tick);
  const slips = 1 + draw(4);
  for (let i = 0; i < slips; i++) {
    const at = draw(ticks.length);
    const kind = draw(3);
    if (kind === 0) ticks = ticks.filter((_, j) => j !== at);
    else if (kind === 1) ticks = ticks.map((tick, j) => (j === at ? tick + draw(7) - 3 : tick));
    else ticks = [...ticks, draw(game.maxTicks)];
  }
  return keepGaps(ticks);
}

function checkScore(state: HeliState): void {
  expect(state.score).toBeLessThanOrEqual(MAX_SCORE);
  expect(state.score).toBe(PASS_POINTS * state.passes + CENTER_BONUS * state.centered);
  expect(state.centered).toBeLessThanOrEqual(state.passes);
  expect(state.passes).toBeLessThanOrEqual(WALL_COUNT);
}

describe("fuzz", () => {
  test("2 000 games of random or slipped inputs never beat the maximum", () => {
    const draw = drawer("fuzz");
    const plans = Array.from({ length: BASE_PLANS }, (_, i) => referenceBot(seedOf(`fuzz-plan/${i}`)).events);
    const causes = new Set<number>();
    let best = 0;
    for (let i = 0; i < GAMES; i++) {
      const plan = i % 2 === 1 ? i % BASE_PLANS : -1;
      const seed = seedOf(plan >= 0 ? `fuzz-plan/${plan}` : `fuzz/${i}`);
      const events = plan >= 0 ? perturbed(plans[plan]!, draw) : randomTaps(draw);
      const loose = playLoose(game, seed, events);
      checkScore(loose.state);
      const replay = simulate(game, seed, trimToEnd(events, loose.ticks), loose.ticks);
      expect(replay.ok).toBe(true);
      if (replay.ok) expect(replay.value.stateHash).toBe(stateHash(game, loose.state));
      if (loose.state.phase === PHASE_CRASHED) causes.add(loose.state.crashCause);
      best = Math.max(best, loose.state.score);
    }
    expect(best).toBeGreaterThanOrEqual(MAX_SCORE - 50);
    expect([...causes].sort()).toEqual([CRASH_CEILING, CRASH_FLOOR, CRASH_PARTITION]);
  }, HEAVY_TIMEOUT_MS);
});
