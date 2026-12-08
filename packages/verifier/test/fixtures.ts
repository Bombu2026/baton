import {
  APP_SALT_DEV,
  base58Encode,
  createReplay,
  createRegistry,
  daySeed,
  engineId,
  isOnCurve,
  parsePubkey,
  playerSeed,
  sha256,
  simulate,
  utf8,
  type GameDefinition,
  type InputEvent,
  type Replay,
} from "@baton/engine";
import { toyGame } from "../../engine/src/testing/toy-game";
import { toyBot } from "../../engine/src/testing/toy-bot";
import { testPlayer } from "../../engine/src/testing/players";

export const DAY = 20_794;
export const registry = createRegistry([toyGame]);
export const toyCalendar = (): string => toyGame.id;
export const opts = { day: DAY, appSalt: APP_SALT_DEV, gameForDay: toyCalendar };
/** What `main` imports: the toy game and the frozen calendar that pins it on `DAY`. */
export const toyGamesModule = Object.freeze({ registry, calendar: Object.freeze([{ day: DAY, game: toyGame.id, engine: engineId(toyGame) }]) });

interface TapState {
  readonly tick: number;
  readonly taps: number;
  readonly bonus: number;
}

const TAP_TICKS = 60;
const TAP_GAP = 6;

// Barely depends on the seed: the same taps replay under any key, with one bonus point for half
// of the keys. It stands in for a game whose seed changes too little, which lets a run be copied.
export const tapGame: GameDefinition<TapState> = {
  id: "tap-count",
  version: 1,
  tickRate: 60,
  maxTicks: TAP_TICKS,
  maxScore: 100,
  minEventGapTicks: TAP_GAP,
  maxEvents: TAP_TICKS / TAP_GAP,
  init: (seed) => ({ tick: 0, taps: 0, bonus: seed[0]! & 1 }),
  step: (state, events) => ({ ...state, tick: state.tick + 1, taps: state.taps + events.length }),
  isOver: (state) => state.tick >= TAP_TICKS,
  score: (state) => state.taps * 2 + state.bonus,
  serialize: (state) => Int32Array.of(state.tick, state.taps, state.bonus),
};

export const tapRegistry = createRegistry([toyGame, tapGame]);
export const tapOpts = { day: DAY, appSalt: APP_SALT_DEV, gameForDay: (): string => tapGame.id };

const seedOf = (player: string, day: number, appSalt = APP_SALT_DEV): Uint8Array => {
  const key = parsePubkey(player);
  if (!key.ok) throw new Error(`bad test player ${player}`);
  return playerSeed(daySeed(day, appSalt), key.value);
};

export function tapBonus(player: string, day = DAY): number {
  return seedOf(player, day)[0]! & 1;
}

// A run of `taps` taps, every sixth tick from `offset`, replayed under `player`.
export function tapReplay(player: string, taps: number, offset = 0, day = DAY): Replay {
  const events: InputEvent[] = Array.from({ length: taps }, (_, i) => ({ tick: offset + i * TAP_GAP, code: 1, x: 0, y: 0 }));
  const run = simulate(tapGame, seedOf(player, day), events, TAP_TICKS);
  if (!run.ok) throw new Error(run.error);
  return createReplay(tapGame, { day, player, events, ticks: run.value.ticksRun, score: run.value.score, stateHash: run.value.stateHash });
}

export function honestReplay(player: string, accuracy: number, extraWait = 10, day = DAY, appSalt = APP_SALT_DEV): Replay {
  const seed = seedOf(player, day, appSalt);
  const bot = toyBot(seed, sha256(utf8(`bot/${player}/${accuracy}/${extraWait}`)), accuracy, extraWait);
  const run = simulate(toyGame, seed, bot.events, bot.ticks);
  if (!run.ok) throw new Error(run.error);
  return createReplay(toyGame, {
    day,
    player,
    events: bot.events,
    ticks: run.value.ticksRun,
    score: run.value.score,
    stateHash: run.value.stateHash,
  });
}

export function offCurvePlayer(index: number): string {
  for (let i = 0; ; i++) {
    const bytes = sha256(utf8(`off-curve/${index}/${i}`));
    if (!isOnCurve(bytes)) return base58Encode(bytes);
  }
}

export { testPlayer };
