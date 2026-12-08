import { createReplay, type Replay } from "../core/replay";
import type { RunResult } from "./run-game";
import type { GameModule } from "./types";

export function buildReplay<S>(module: GameModule<S>, day: number, player: string, result: RunResult): Replay {
  return createReplay(module.definition, {
    day,
    player,
    events: result.events,
    ticks: result.ticks,
    score: result.score,
    stateHash: result.stateHash,
  });
}
