import { rngFromSeed, rngInt, type InputEvent, type RngState } from "@baton/engine";
import {
  AIM_MAX,
  axisAt,
  descendingCrossing,
  GRAVITY,
  LAUNCH_X,
  LAUNCH_Y,
  launchFor,
  NO_CROSSING,
  OUTCOME_CLEAN,
  POWER_MAX,
  resolveShot,
  VX_GAIN,
  type Couple,
} from "./rules-physics";
import { CODE_THROW, currentCouple, MIN_AIM_TICKS, PHASE_AIM, suggestionBoxGame, type SuggestionState } from "./rules";

export interface Aim {
  readonly aim: number;
  readonly power: number;
}

export interface BotRun {
  readonly events: readonly InputEvent[];
  readonly ticks: number;
  readonly score: number;
}

interface Candidate extends Aim {
  readonly distance: number;
}

function bestAimAtPower(couple: Couple, power: number): Candidate | null {
  const launch = launchFor(0, power, couple.wind);
  const n = descendingCrossing(LAUNCH_Y, launch.vy, GRAVITY, couple.boxTop);
  if (n === NO_CROSSING) return null;
  const drift = axisAt(LAUNCH_X, 0, launch.ax, n);
  const ideal = Math.round((couple.boxX - drift) / (VX_GAIN * n));
  let best: Candidate | null = null;
  for (const aim of [ideal - 1, ideal, ideal + 1]) {
    if (aim < -AIM_MAX || aim > AIM_MAX) continue;
    const shot = resolveShot(couple, aim, power);
    const distance = Math.abs(shot.offset);
    if (shot.outcome === OUTCOME_CLEAN && (best === null || distance < best.distance)) best = { aim, power, distance };
  }
  return best;
}

const perfectCache = new WeakMap<Couple, Aim>();

// The clean throw that lands closest to the centre of the opening; the weakest such throw on ties.
export function perfectThrow(couple: Couple): Aim {
  const cached = perfectCache.get(couple);
  if (cached !== undefined) return cached;
  let best: Candidate | null = null;
  for (let power = 0; power <= POWER_MAX; power++) {
    const candidate = bestAimAtPower(couple, power);
    if (candidate !== null && (best === null || candidate.distance < best.distance)) best = candidate;
  }
  if (best === null) throw new Error("perfectThrow: no clean throw reaches this box");
  const aim = { aim: best.aim, power: best.power };
  perfectCache.set(couple, aim);
  return aim;
}

type Planner = (state: SuggestionState) => { readonly event: InputEvent; readonly wait: number } | null;

function playWith(seed: Uint8Array, plan: Planner): BotRun {
  const def = suggestionBoxGame;
  let state = def.init(seed);
  const events: InputEvent[] = [];
  let pending: InputEvent | null = null;
  while (!def.isOver(state)) {
    if (pending === null && state.phase === PHASE_AIM && state.tick === state.phaseTick) {
      const next = plan(state);
      pending = next === null ? null : { ...next.event, tick: state.tick + next.wait };
    }
    const fire = pending !== null && pending.tick === state.tick ? [pending] : [];
    if (fire.length > 0) {
      events.push(...fire);
      pending = null;
    }
    state = def.step(state, fire);
  }
  return { events, ticks: state.tick, score: def.score(state) };
}

export function perfectBot(seed: Uint8Array, thinkTicks = MIN_AIM_TICKS): BotRun {
  return playWith(seed, (state) => {
    const aim = perfectThrow(currentCouple(state));
    return { event: { tick: 0, code: CODE_THROW, x: aim.aim, y: aim.power }, wait: thinkTicks };
  });
}

export interface Noise {
  readonly aim: number;
  readonly power: number;
  readonly extraThinkTicks: number;
}

export const HUMAN_NOISE: Noise = { aim: 8, power: 12, extraThinkTicks: 120 };

// Triangular noise in [-spread, spread], centred on zero: a shaky hand.
function wobble(rng: RngState, spread: number): { readonly value: number; readonly rng: RngState } {
  const a = rngInt(rng, spread + 1);
  const b = rngInt(a.state, spread + 1);
  return { value: a.value - b.value, rng: b.state };
}

export function noisyBot(seed: Uint8Array, botSeed: Uint8Array, noise: Noise = HUMAN_NOISE): BotRun {
  let rng = rngFromSeed(botSeed);
  return playWith(seed, (state) => {
    const aim = perfectThrow(currentCouple(state));
    const dx = wobble(rng, noise.aim);
    const dy = wobble(dx.rng, noise.power);
    const think = rngInt(dy.rng, noise.extraThinkTicks + 1);
    rng = think.state;
    const event = { tick: 0, code: CODE_THROW, x: aim.aim + dx.value, y: aim.power + dy.value };
    return { event, wait: MIN_AIM_TICKS + think.value };
  });
}
