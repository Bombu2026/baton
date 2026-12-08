import { utf8 } from "../core/bytes";
import type { InputEvent } from "../core/inputs";
import { rngFromSeed, rngInt, type RngState } from "../core/rng";
import { sha256 } from "../core/sha256";
import { simulate } from "../core/simulate";
import { toyBot } from "./toy-bot";
import { toyGame } from "./toy-game";

const TICK_JITTER = 40;

function randomTaps(state: RngState): { events: InputEvent[]; state: RngState } {
  let s = state;
  const draw = (n: number): number => {
    const r = rngInt(s, n);
    s = r.state;
    return r.value;
  };
  const events: InputEvent[] = [];
  for (let tick = draw(30); tick < toyGame.maxTicks && events.length < toyGame.maxEvents; ) {
    events.push({ tick, code: draw(3), x: draw(360), y: draw(640) });
    tick += toyGame.minEventGapTicks + draw(TICK_JITTER);
  }
  return { events, state: s };
}

// Even games use random taps, odd games a bot of varying accuracy. Returns one stateHash per game.
export function determinismCorpus(games: number): readonly string[] {
  let state = rngFromSeed(sha256(utf8("baton/test/determinism")));
  const hashes: string[] = [];
  for (let i = 0; i < games; i++) {
    const seed = sha256(utf8(`baton/test/determinism/${i}`));
    let events: readonly InputEvent[];
    if (i % 2 === 0) {
      const sample = randomTaps(state);
      state = sample.state;
      events = sample.events;
    } else {
      events = toyBot(seed, sha256(utf8(`bot/${i}`)), 50 + (i % 51)).events;
    }
    const run = simulate(toyGame, seed, events, toyGame.maxTicks);
    hashes.push(run.ok ? run.value.stateHash : `error:${run.error}`);
  }
  return hashes;
}
