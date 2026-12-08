// Regenerates ../vectors.json. Run with: bun packages/games/src/suggestion-box/test/make-vectors.ts
import { join } from "node:path";
import { base64UrlEncode, encodeInputs, engineId, simulate, toHex, type InputEvent } from "@baton/engine";
import { noisyBot, perfectBot, perfectThrow } from "../bot";
import { AIM_MAX, OUTCOME_RIM, POWER_MAX, resolveShot } from "../rules-physics";
import { currentCouple, MIN_AIM_TICKS, PHASE_AIM, suggestionBoxGame as game, type SuggestionState } from "../rules";
import { seedFor, throwAt } from "./helpers";

function rimEvent(state: SuggestionState): InputEvent {
  const couple = currentCouple(state);
  const best = perfectThrow(couple);
  for (let delta = 1; delta < AIM_MAX; delta++) {
    for (const aim of [best.aim + delta, best.aim - delta]) {
      if (resolveShot(couple, aim, best.power).outcome === OUTCOME_RIM) return throwAt(state.tick, aim, best.power);
    }
  }
  throw new Error("no rim throw for this box");
}

// Clean, clean, rim, clean, miss, timeout, then clean to the end.
function mixedEvents(seed: Uint8Array): InputEvent[] {
  const events: InputEvent[] = [];
  let s = game.init(seed);
  let throwNo = 0;
  while (!game.isOver(s)) {
    let now: InputEvent[] = [];
    if (s.phase === PHASE_AIM && s.tick - s.phaseTick === MIN_AIM_TICKS + 5) {
      if (throwNo === 2) now = [rimEvent(s)];
      else if (throwNo === 4) now = [throwAt(s.tick, AIM_MAX, POWER_MAX)];
      else if (throwNo !== 5) {
        const best = perfectThrow(currentCouple(s));
        now = [throwAt(s.tick, best.aim, best.power)];
      }
      throwNo++;
    }
    events.push(...now);
    s = game.step(s, now);
  }
  return events;
}

function vector(name: string, seed: Uint8Array, events: readonly InputEvent[]) {
  const run = simulate(game, seed, events, game.maxTicks);
  if (!run.ok) throw new Error(`${name}: ${run.error}`);
  return { name, seed: toHex(seed), ticks: run.value.ticksRun, inputs: base64UrlEncode(encodeInputs(events)), score: run.value.score, stateHash: run.value.stateHash };
}

const perfectSeed = seedFor("vectors/perfect");
const noisySeed = seedFor("vectors/noisy");
const mixedSeed = seedFor("vectors/mixed");
const vectors = [
  vector("perfect-bot", perfectSeed, perfectBot(perfectSeed).events),
  vector("noisy-bot", noisySeed, noisyBot(noisySeed, seedFor("vectors/noisy-hand")).events),
  vector("mixed-rim-miss-timeout", mixedSeed, mixedEvents(mixedSeed)),
  vector("silent-timeouts", seedFor("vectors/silent"), []),
];
const file = join(import.meta.dir, "..", "vectors.json");
await Bun.write(file, `${JSON.stringify({ engine: engineId(game), vectors }, null, 2)}\n`);
process.stdout.write(`${file}: ${vectors.map((v) => `${v.name}=${v.score}`).join(", ")}\n`);
