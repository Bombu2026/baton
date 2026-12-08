import { describe, expect, test } from "bun:test";
import { stateHash } from "@baton/engine";
import {
  CENTER_BONUS,
  FLIGHT_TICKS,
  helicopterMoneyGame as game,
  initHeli,
  MAX_SCORE,
  PASS_POINTS,
  PHASE_CRASHED,
  PHASE_FLYING,
  PHASE_READY,
  PHASE_TIME_UP,
  READY_TICKS,
  stepHeli,
  TAP,
  timeLeftTicks,
  type HeliState,
} from "./rules";
import {
  CEILING_Y,
  CENTER_TOLERANCE,
  CRASH_CEILING,
  CRASH_FLOOR,
  CRASH_NONE,
  CRASH_PARTITION,
  FLAP_VELOCITY,
  FLOOR_Y,
  FP,
  GRAVITY,
  MAX_FALL_SPEED,
  PLAYER_HALF,
  PLAYER_X,
  START_Y,
  WALL_COUNT,
  WALL_WIDTH,
  crashCauseAt,
  hitsPartition,
  openingOf,
} from "./rules-world";
import { deepFreeze, seedOf, tapAt } from "./test-support";

const NO_EVENTS = [] as const;
const TAP_EVENT = [tapAt(0)] as const;
const SEED = seedOf("rules");

// A flying state at a chosen flight tick. vy = -GRAVITY keeps y unchanged on the next idle step.
function flying(overrides: Partial<HeliState>): HeliState {
  return { ...initHeli(SEED), phase: PHASE_FLYING, vy: -GRAVITY, ...overrides };
}

function run(state: HeliState, steps: number, tapSteps: readonly number[] = []): HeliState {
  let current = state;
  for (let i = 0; i < steps; i++) current = stepHeli(current, tapSteps.includes(i) ? TAP_EVENT : NO_EVENTS);
  return current;
}

const center0 = (): number => initHeli(SEED).heights[0]!;
const halfOpening0 = (): number => openingOf(0) / 2;

describe("definition", () => {
  test("declares the engine contract", () => {
    expect(game.id).toBe("helicopter-money");
    expect(game.version).toBe(1);
    expect(game.tickRate).toBe(60);
    expect(FLIGHT_TICKS).toBe(90 * 60);
    expect(game.maxTicks).toBe(READY_TICKS + FLIGHT_TICKS);
    expect(game.maxScore).toBe(MAX_SCORE);
    expect(MAX_SCORE).toBe(WALL_COUNT * (PASS_POINTS + CENTER_BONUS));
    expect(PASS_POINTS).toBe(10);
    expect(CENTER_BONUS).toBe(5);
  });

  test("init starts in the ready phase at mid duct with no score", () => {
    const state = initHeli(SEED);
    expect(state.phase).toBe(PHASE_READY);
    expect(state.tick).toBe(0);
    expect(state.y).toBe(START_Y * FP);
    expect(state.vy).toBe(0);
    expect(game.score(state)).toBe(0);
    expect(game.isOver(state)).toBe(false);
    expect(state.heights.length).toBe(WALL_COUNT);
  });
});

describe("ready phase", () => {
  test("the PDG hovers until the first tap and the clock shows 90 s", () => {
    const waited = run(initHeli(SEED), READY_TICKS - 1);
    expect(waited.phase).toBe(PHASE_READY);
    expect(waited.y).toBe(START_Y * FP);
    expect(timeLeftTicks(waited)).toBe(FLIGHT_TICKS);
  });

  test("the flight starts by itself after the ready delay, then gravity pulls", () => {
    const started = run(initHeli(SEED), READY_TICKS);
    expect(started.phase).toBe(PHASE_FLYING);
    expect(started.y).toBe(START_Y * FP);
    const falling = stepHeli(started, NO_EVENTS);
    expect(falling.vy).toBe(GRAVITY);
    expect(falling.y).toBe(START_Y * FP + GRAVITY);
  });

  test("the first tap starts the flight with one rotor turn", () => {
    const state = stepHeli(initHeli(SEED), TAP_EVENT);
    expect(state.phase).toBe(PHASE_FLYING);
    expect(state.vy).toBe(-FLAP_VELOCITY);
    expect(state.y).toBe(START_Y * FP - FLAP_VELOCITY);
    expect(state.taps).toBe(1);
    expect(state.lastTapTick).toBe(0);
    expect(state.flightTicks).toBe(1);
  });

  test("codes other than a tap are ignored", () => {
    const state = stepHeli(initHeli(SEED), [tapAt(0, 0), tapAt(0, 2)]);
    expect(state.phase).toBe(PHASE_READY);
    expect(state.taps).toBe(0);
  });
});

describe("flight physics", () => {
  test("a tap sets a fixed upward speed, whatever the fall speed", () => {
    const fast = stepHeli(flying({ vy: MAX_FALL_SPEED }), TAP_EVENT);
    const slow = stepHeli(flying({ vy: -FLAP_VELOCITY }), TAP_EVENT);
    expect(fast.vy).toBe(-FLAP_VELOCITY);
    expect(slow.vy).toBe(-FLAP_VELOCITY);
  });

  test("the fall speed is capped", () => {
    const state = stepHeli(flying({ vy: MAX_FALL_SPEED }), NO_EVENTS);
    expect(state.vy).toBe(MAX_FALL_SPEED);
  });

  test("the time left counts flight ticks down to zero", () => {
    expect(timeLeftTicks(flying({ flightTicks: 600 }))).toBe(FLIGHT_TICKS - 600);
    expect(timeLeftTicks(flying({ flightTicks: FLIGHT_TICKS + 5 }))).toBe(0);
  });
});

describe("collisions, to the 1/256 pixel", () => {
  test("touching the ceiling is safe, one unit above crashes", () => {
    const touching = (CEILING_Y + PLAYER_HALF) * FP;
    const safe = stepHeli(flying({ y: touching + FLAP_VELOCITY }), TAP_EVENT);
    expect(safe.phase).toBe(PHASE_FLYING);
    const crashed = stepHeli(flying({ y: touching + FLAP_VELOCITY - 1 }), TAP_EVENT);
    expect(crashed.phase).toBe(PHASE_CRASHED);
    expect(crashed.crashCause).toBe(CRASH_CEILING);
  });

  test("touching the floor is safe, one unit below crashes", () => {
    const touching = (FLOOR_Y - PLAYER_HALF) * FP;
    expect(stepHeli(flying({ y: touching - GRAVITY, vy: 0 }), NO_EVENTS).phase).toBe(PHASE_FLYING);
    const crashed = stepHeli(flying({ y: touching - GRAVITY + 1, vy: 0 }), NO_EVENTS);
    expect(crashed.crashCause).toBe(CRASH_FLOOR);
    expect(game.isOver(crashed)).toBe(true);
  });

  test("the partition front face: touching is safe, overlapping crashes", () => {
    const outside = (center0() - halfOpening0()) * FP;
    const touching = run(flying({ flightTicks: 222, y: outside }), 1);
    expect(touching.phase).toBe(PHASE_FLYING);
    const hit = stepHeli(touching, NO_EVENTS);
    expect(hit.flightTicks).toBe(224);
    expect(hit.crashCause).toBe(CRASH_PARTITION);
  });

  test("the gap top and bottom edges are exact", () => {
    const top = (center0() - halfOpening0() + PLAYER_HALF) * FP;
    const bottom = (center0() + halfOpening0() - PLAYER_HALF) * FP;
    expect(stepHeli(flying({ flightTicks: 230, y: top }), NO_EVENTS).phase).toBe(PHASE_FLYING);
    expect(stepHeli(flying({ flightTicks: 230, y: top - 1 }), NO_EVENTS).crashCause).toBe(CRASH_PARTITION);
    expect(stepHeli(flying({ flightTicks: 230, y: bottom }), NO_EVENTS).phase).toBe(PHASE_FLYING);
    expect(stepHeli(flying({ flightTicks: 230, y: bottom + 1 }), NO_EVENTS).crashCause).toBe(CRASH_PARTITION);
  });

  test("hitsPartition checks both faces of the partition exactly", () => {
    const outsideY = 100 * FP;
    const playerRight = (PLAYER_X + PLAYER_HALF) * FP;
    const playerLeft = (PLAYER_X - PLAYER_HALF) * FP;
    const behind = playerLeft - WALL_WIDTH * FP;
    expect(hitsPartition(outsideY, playerRight, 400, 140)).toBe(false);
    expect(hitsPartition(outsideY, playerRight - 1, 400, 140)).toBe(true);
    expect(hitsPartition(outsideY, behind, 400, 140)).toBe(false);
    expect(hitsPartition(outsideY, behind + 1, 400, 140)).toBe(true);
    expect(hitsPartition(400 * FP, playerRight - 1, 400, 140)).toBe(false);
  });

  test("no partition is checked once every wall is behind", () => {
    const y = 300 * FP;
    expect(crashCauseAt(y, 5000, WALL_COUNT, initHeli(SEED).heights)).toBe(CRASH_NONE);
  });
});

describe("scoring", () => {
  // Wall 0: its middle crosses the PDG at flight tick 243 and its back clears him at 263.
  const SAMPLE_TICK = 243;
  const CLEAR_TICK = 263;

  test("a centered passage scores 15, at the exact tolerance", () => {
    const y = (center0() - CENTER_TOLERANCE) * FP;
    const sampled = run(flying({ flightTicks: SAMPLE_TICK - 1, y }), 1);
    expect(sampled.centerMark).toBe(1);
    expect(sampled.score).toBe(0);
    const passed = run(sampled, CLEAR_TICK - SAMPLE_TICK);
    expect(passed.phase).toBe(PHASE_FLYING);
    expect(passed.score).toBe(PASS_POINTS + CENTER_BONUS);
    expect(passed.passes).toBe(1);
    expect(passed.centered).toBe(1);
    expect(passed.nextWall).toBe(1);
    expect(passed.lastPassPoints).toBe(15);
    expect(passed.lastPassTick).toBe(passed.tick);
  });

  test("one unit outside the tolerance scores 10", () => {
    const y = (center0() - CENTER_TOLERANCE) * FP - 1;
    const passed = run(flying({ flightTicks: SAMPLE_TICK - 1, y }), 1 + CLEAR_TICK - SAMPLE_TICK);
    expect(passed.score).toBe(PASS_POINTS);
    expect(passed.centered).toBe(0);
    expect(passed.lastPassPoints).toBe(10);
  });

  test("the lower side of the tolerance is centered too", () => {
    const y = (center0() + CENTER_TOLERANCE) * FP;
    const passed = run(flying({ flightTicks: SAMPLE_TICK - 1, y }), 1 + CLEAR_TICK - SAMPLE_TICK, [1]);
    expect(passed.score).toBe(15);
  });

  test("points come only once the PDG fully clears the partition", () => {
    const y = center0() * FP;
    const inside = run(flying({ flightTicks: SAMPLE_TICK - 1, y }), CLEAR_TICK - SAMPLE_TICK, [1]);
    expect(inside.score).toBe(0);
    expect(stepHeli(inside, NO_EVENTS).score).toBe(15);
  });

  test("a crash inside the partition scores nothing for it", () => {
    const y = (center0() + halfOpening0() - PLAYER_HALF) * FP;
    const crashed = run(flying({ flightTicks: SAMPLE_TICK - 1, y, vy: 0 }), 5);
    expect(crashed.phase).toBe(PHASE_CRASHED);
    expect(crashed.score).toBe(0);
  });
});

describe("end of the game", () => {
  test("the flight ends after exactly 90 seconds", () => {
    const before = stepHeli(flying({ flightTicks: FLIGHT_TICKS - 2, nextWall: WALL_COUNT, y: 300 * FP }), NO_EVENTS);
    expect(game.isOver(before)).toBe(false);
    const last = stepHeli(before, NO_EVENTS);
    expect(last.phase).toBe(PHASE_TIME_UP);
    expect(game.isOver(last)).toBe(true);
    expect(timeLeftTicks(last)).toBe(0);
  });

  test("a finished game no longer moves", () => {
    const crashed = stepHeli(flying({ y: (CEILING_Y + PLAYER_HALF) * FP }), TAP_EVENT);
    expect(stepHeli(crashed, TAP_EVENT)).toBe(crashed);
  });

  test("the tick limit ends the game whatever the phase", () => {
    expect(game.isOver({ ...initHeli(SEED), tick: game.maxTicks })).toBe(true);
  });

  test("a game without input crashes on the floor soon after the auto-start", () => {
    let state = initHeli(SEED);
    while (!game.isOver(state)) state = stepHeli(state, NO_EVENTS);
    expect(state.crashCause).toBe(CRASH_FLOOR);
    expect(state.tick).toBeLessThan(READY_TICKS + 60);
  });
});

describe("purity and serialization", () => {
  test("step never mutates the state it receives", () => {
    const frozen = deepFreeze(flying({ flightTicks: 242, y: center0() * FP }));
    const before = stateHash(game, frozen);
    expect(() => run(frozen, 30, [3, 20])).not.toThrow();
    expect(stateHash(game, frozen)).toBe(before);
  });

  test("serialize covers the dynamic fields and every partition height", () => {
    const state = run(stepHeli(initHeli(SEED), TAP_EVENT), 10);
    const words = game.serialize(state);
    expect(words.length).toBe(15 + WALL_COUNT);
    expect(Array.from(words.slice(15))).toEqual([...state.heights]);
    expect(stateHash(game, state)).not.toBe(stateHash(game, { ...state, vy: state.vy + 1 }));
  });

  test("the same seed and inputs give the same hash", () => {
    const a = run(stepHeli(initHeli(seedOf(7)), TAP_EVENT), 50, [10, 30]);
    const b = run(stepHeli(initHeli(seedOf(7)), TAP_EVENT), 50, [10, 30]);
    expect(stateHash(game, a)).toBe(stateHash(game, b));
  });

  test("the code of a tap is the one the input layer sends", () => {
    expect(TAP).toBe(1);
  });
});
