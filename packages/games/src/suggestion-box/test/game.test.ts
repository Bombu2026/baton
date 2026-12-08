import { describe, expect, test } from "bun:test";
import { simulate, stateHash, type InputEvent } from "@baton/engine";
import { COUPLES, OFFSET_MAX, THROWS } from "../rules-content";
import { AIM_MAX, MAX_FLIGHT_TICKS, OUTCOME_CLEAN, OUTCOME_MISS, OUTCOME_NONE, OUTCOME_TIMEOUT, POWER_MAX } from "../rules-physics";
import { MAX_SCORE } from "../rules-score";
import {
  AIM_TIMEOUT_TICKS,
  CODE_THROW,
  currentCouple,
  MIN_AIM_TICKS,
  PHASE_AIM,
  PHASE_FLIGHT,
  PHASE_OVER,
  PHASE_RESULT,
  RESULT_TICKS,
  suggestionBoxGame as game,
  throwsLeft,
  type SuggestionState,
} from "../rules";
import { perfectThrow } from "../bot";
import { deepFreeze, seedFor, throwAt } from "./helpers";

const SEED = seedFor("game");

function run(state: SuggestionState, ticks: number, events: readonly InputEvent[] = []): SuggestionState {
  let s = state;
  for (let i = 0; i < ticks; i++) s = game.step(s, events.filter((e) => e.tick === s.tick));
  return s;
}

function perfectEvent(state: SuggestionState): InputEvent {
  const aim = perfectThrow(currentCouple(state));
  return throwAt(state.tick, aim.aim, aim.power);
}

describe("definition", () => {
  test("declares its identity and limits", () => {
    expect(game.id).toBe("suggestion-box");
    expect(game.version).toBe(2);
    expect(game.tickRate).toBe(60);
    expect(game.maxScore).toBe(MAX_SCORE);
    expect(game.maxTicks).toBe(THROWS * (AIM_TIMEOUT_TICKS + MAX_FLIGHT_TICKS + RESULT_TICKS));
    expect(game.maxTicks).toBeLessThanOrEqual(90 * 60);
    expect(game.minEventGapTicks).toBeGreaterThanOrEqual(6);
    expect(game.maxEvents).toBeGreaterThanOrEqual(THROWS);
  });

  test("the worst-case encoded inputs stay under 3 800 bytes", () => {
    const worstEventBytes = 2 + 1 + 3 + 3;
    expect(game.maxEvents * worstEventBytes).toBeLessThan(3800);
  });
});

describe("init", () => {
  test("starts aiming at the first box with an empty score", () => {
    const s = game.init(SEED);
    expect(s.tick).toBe(0);
    expect(s.phase).toBe(PHASE_AIM);
    expect(s.phaseTick).toBe(0);
    expect(s.throwIndex).toBe(0);
    expect(s.tally.score).toBe(0);
    expect(s.shot.outcome).toBe(OUTCOME_NONE);
    expect(throwsLeft(s)).toBe(THROWS);
    expect(game.isOver(s)).toBe(false);
  });

  test("the seed permutes the twelve fixed couples", () => {
    const sorted = [...Array(THROWS).keys()];
    const orders = [0, 1, 2, 3, 4].map((i) => game.init(seedFor(`perm/${i}`)).order);
    for (const order of orders) expect([...order].sort((a, b) => a - b)).toEqual(sorted);
    expect(new Set(orders.map((o) => o.join(","))).size).toBe(orders.length);
    expect(game.init(SEED).order).toEqual(game.init(SEED).order);
    expect(COUPLES.length).toBe(THROWS);
  });

  test("the seed also shifts each box by a bounded sub-pixel offset", () => {
    const s = game.init(SEED);
    expect(s.offsets.length).toBe(THROWS);
    expect(game.init(SEED).offsets).toEqual(s.offsets);
    const all = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => game.init(seedFor(`offsets/${i}`)).offsets);
    for (const offset of all) {
      expect(Number.isInteger(offset)).toBe(true);
      expect(Math.abs(offset)).toBeLessThanOrEqual(OFFSET_MAX);
    }
    expect(new Set(all).size).toBeGreaterThan(all.length - 4);
    expect(all.some((o) => o % 256 !== 0)).toBe(true);
  });

  test("the current box is the table couple moved by the offset of this throw", () => {
    const s = game.init(SEED);
    const base = COUPLES[s.order[0]!]!;
    expect(currentCouple(s)).toEqual({ ...base, boxX: base.boxX + s.offsets[0]! });
  });
});

describe("a throw", () => {
  test("is ignored before the reaction delay", () => {
    const s = run(game.init(SEED), MIN_AIM_TICKS - 1);
    const next = game.step(s, [throwAt(s.tick, 0, 150)]);
    expect(next.phase).toBe(PHASE_AIM);
    expect(next.tick).toBe(MIN_AIM_TICKS);
  });

  test("launches after the reaction delay and resolves its outcome", () => {
    const s = run(game.init(SEED), MIN_AIM_TICKS);
    const next = game.step(s, [perfectEvent(s)]);
    expect(next.phase).toBe(PHASE_FLIGHT);
    expect(next.phaseTick).toBe(s.tick + 1);
    expect(next.shot.outcome).toBe(OUTCOME_CLEAN);
    expect(next.tally.score).toBe(0);
  });

  test("ignores other codes, extra throws in flight and throws during the result", () => {
    const s = run(game.init(SEED), MIN_AIM_TICKS);
    expect(game.step(s, [throwAt(s.tick, 0, 150, 2)]).phase).toBe(PHASE_AIM);
    const flying = game.step(s, [perfectEvent(s)]);
    const again = game.step(flying, [throwAt(flying.tick, -AIM_MAX, 0)]);
    expect(again.shot).toEqual(flying.shot);
    const landed = run(flying, flying.shot.flightTicks);
    expect(landed.phase).toBe(PHASE_RESULT);
    const during = game.step(landed, [throwAt(landed.tick, 0, 150)]);
    expect(during.phase).toBe(PHASE_RESULT);
    expect(during.shot).toEqual(landed.shot);
  });

  test("the replay rejects two inputs closer than the minimal gap", () => {
    const tooClose = [throwAt(30, 0, 150), throwAt(30 + game.minEventGapTicks - 1, 0, 150)];
    const spaced = [throwAt(30, 0, 150), throwAt(30 + game.minEventGapTicks, 0, 150)];
    expect(simulate(game, SEED, tooClose, game.maxTicks)).toEqual({ ok: false, error: "event-gap" });
    expect(simulate(game, SEED, spaced, game.maxTicks).ok).toBe(true);
  });

  test("keeps the first throw when two arrive on the same tick", () => {
    const s = run(game.init(SEED), MIN_AIM_TICKS);
    const next = game.step(s, [perfectEvent(s), throwAt(s.tick, AIM_MAX, POWER_MAX)]);
    expect(next.shot.outcome).toBe(OUTCOME_CLEAN);
  });

  test("clamps out-of-range aim and power", () => {
    const s = run(game.init(SEED), MIN_AIM_TICKS);
    const wild = game.step(s, [throwAt(s.tick, 32767, -32768)]);
    const bounded = game.step(s, [throwAt(s.tick, AIM_MAX, 0)]);
    expect(wild.shot).toEqual(bounded.shot);
    expect(wild.shot.aim).toBe(AIM_MAX);
    expect(wild.shot.power).toBe(0);
  });

  test("scores on landing, shows the result, then moves the box", () => {
    const s = run(game.init(SEED), MIN_AIM_TICKS);
    const flying = game.step(s, [perfectEvent(s)]);
    const before = run(flying, flying.shot.flightTicks - 1);
    expect(before.phase).toBe(PHASE_FLIGHT);
    const landed = game.step(before, []);
    expect(landed.phase).toBe(PHASE_RESULT);
    expect(landed.tally.score).toBe(3);
    expect(landed.lastPoints).toBe(3);
    const next = run(landed, RESULT_TICKS);
    expect(next.phase).toBe(PHASE_AIM);
    expect(next.throwIndex).toBe(1);
    expect(next.phaseTick).toBe(next.tick);
    expect(throwsLeft(next)).toBe(THROWS - 1);
    expect(currentCouple(next)).toEqual({ ...COUPLES[next.order[1]!]!, boxX: COUPLES[next.order[1]!]!.boxX + next.offsets[1]! });
  });
});

describe("timeouts and the end of the game", () => {
  test("a throw not made in time counts as a miss", () => {
    const s = run(game.init(SEED), AIM_TIMEOUT_TICKS - 1);
    expect(s.phase).toBe(PHASE_AIM);
    const late = game.step(s, []);
    expect(late.phase).toBe(PHASE_RESULT);
    expect(late.shot.outcome).toBe(OUTCOME_TIMEOUT);
    expect(late.tally.misses).toBe(1);
  });

  test("a silent player ends with zero after twelve timeouts", () => {
    const result = simulate(game, SEED, [], game.maxTicks);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.score).toBe(0);
    expect(result.value.state.phase).toBe(PHASE_OVER);
    expect(result.value.ticksRun).toBe(THROWS * (AIM_TIMEOUT_TICKS + RESULT_TICKS));
  });

  test("the slowest possible game ends exactly at maxTicks", () => {
    const events: InputEvent[] = [];
    let s = game.init(SEED);
    while (!game.isOver(s)) {
      const lastChance = s.phase === PHASE_AIM && s.tick - s.phaseTick === AIM_TIMEOUT_TICKS - 1;
      const tickEvents = lastChance ? [throwAt(s.tick, AIM_MAX, POWER_MAX)] : [];
      events.push(...tickEvents);
      s = game.step(s, tickEvents);
    }
    expect(s.tick).toBe(game.maxTicks);
    expect(s.tally.misses).toBe(THROWS);
    const replay = simulate(game, SEED, events, game.maxTicks);
    expect(replay.ok && replay.value.ticksRun).toBe(game.maxTicks);
  });

  test("the game is over after the twelfth result and stays over", () => {
    const over = run(game.init(SEED), THROWS * (AIM_TIMEOUT_TICKS + RESULT_TICKS));
    expect(game.isOver(over)).toBe(true);
    expect(throwsLeft(over)).toBe(0);
    expect(game.step(over, [throwAt(over.tick, 0, 150)]).tally).toEqual(over.tally);
  });
});

describe("purity and determinism", () => {
  test("step never mutates the state it receives", () => {
    let s = deepFreeze(game.init(SEED));
    for (let i = 0; i < 400; i++) {
      const events = s.phase === PHASE_AIM && s.tick - s.phaseTick === MIN_AIM_TICKS ? [perfectEvent(s)] : [];
      s = deepFreeze(game.step(s, events));
    }
    expect(s.tally.score).toBeGreaterThan(0);
  });

  test("the same seed and inputs give the same hash", () => {
    const events = [throwAt(30, 10, 200), throwAt(400, -30, 120), throwAt(900, 60, 260)];
    const a = simulate(game, SEED, events, game.maxTicks);
    const b = simulate(game, SEED, events, game.maxTicks);
    expect(a.ok && b.ok && a.value.stateHash === b.value.stateHash).toBe(true);
  });

  test("serialize covers the whole state in 32-bit words", () => {
    const s = game.init(SEED);
    const words = game.serialize(s);
    expect(words).toBeInstanceOf(Int32Array);
    expect(words.length).toBe(16 + 2 * THROWS);
    const moved = run(s, MIN_AIM_TICKS);
    expect(stateHash(game, moved)).not.toBe(stateHash(game, s));
    expect(stateHash(game, game.init(seedFor("other")))).not.toBe(stateHash(game, s));
  });

  test("a miss is recorded without points", () => {
    const s = run(game.init(SEED), MIN_AIM_TICKS);
    const flying = game.step(s, [throwAt(s.tick, AIM_MAX, POWER_MAX)]);
    expect(flying.shot.outcome).toBe(OUTCOME_MISS);
    const landed = run(flying, flying.shot.flightTicks);
    expect(landed.lastPoints).toBe(0);
    expect(landed.tally.streak).toBe(0);
  });
});
