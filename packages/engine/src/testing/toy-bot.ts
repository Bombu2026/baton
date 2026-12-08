import type { InputEvent } from "../core/inputs";
import { rngFromSeed, rngInt, type RngState } from "../core/rng";
import { TOY_HALF, TOY_HEIGHT, TOY_TAP, TOY_WIDTH, toyGame, type ToyState } from "./toy-game";

export interface BotRun {
  readonly events: readonly InputEvent[];
  readonly ticks: number;
}

const FIRST_TAP_TICK = 12;
const EXTRA_WAIT_TICKS = 10;
const PERCENT = 100;

function aimTap(state: ToyState, rng: RngState, accuracyPercent: number): { event: InputEvent; rng: RngState } {
  const roll = rngInt(rng, PERCENT);
  const dx = rngInt(roll.state, 2 * TOY_HALF + 1);
  const dy = rngInt(dx.state, 2 * TOY_HALF + 1);
  if (roll.value < accuracyPercent) {
    const event = { tick: state.tick, code: TOY_TAP, x: state.targetX + dx.value - TOY_HALF, y: state.targetY + dy.value - TOY_HALF };
    return { event, rng: dy.state };
  }
  const x = rngInt(dy.state, TOY_WIDTH);
  const y = rngInt(x.state, TOY_HEIGHT);
  return { event: { tick: state.tick, code: TOY_TAP, x: x.value, y: y.value }, rng: y.state };
}

export function toyBot(seed: Uint8Array, botSeed: Uint8Array, accuracyPercent: number, extraWaitTicks = EXTRA_WAIT_TICKS): BotRun {
  let state = toyGame.init(seed);
  let rng = rngFromSeed(botSeed);
  let nextTap = FIRST_TAP_TICK;
  const events: InputEvent[] = [];
  while (!toyGame.isOver(state)) {
    let tickEvents: readonly InputEvent[] = [];
    if (state.tick >= nextTap && events.length < toyGame.maxEvents) {
      const tap = aimTap(state, rng, accuracyPercent);
      const wait = rngInt(tap.rng, extraWaitTicks);
      rng = wait.state;
      nextTap = state.tick + toyGame.minEventGapTicks + wait.value;
      tickEvents = [tap.event];
      events.push(tap.event);
    }
    state = toyGame.step(state, tickEvents);
  }
  return { events, ticks: state.tick };
}
