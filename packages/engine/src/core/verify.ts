import { base64UrlDecode } from "./base64url";
import { engineId, type GameRegistry } from "./game";
import { decodeInputs } from "./inputs";
import { parsePubkey } from "./pubkey";
import type { Replay } from "./replay";
import { daySeed, playerSeed } from "./seeds";
import { simulate } from "./simulate";

export type VerifyReason =
  | "unknown-game"
  | "engine-mismatch"
  | "tick-rate-mismatch"
  | "score-above-max"
  | "invalid-player"
  | "invalid-inputs"
  | "replay-rejected"
  | "ticks-mismatch"
  | "incomplete"
  | "score-mismatch"
  | "state-hash-mismatch";

export type VerifyResult =
  | { readonly ok: true; readonly score: number; readonly stateHash: string; readonly ticks: number }
  | { readonly ok: false; readonly reason: VerifyReason; readonly detail: string };

export interface VerifyOptions {
  readonly appSalt: Uint8Array;
}

const reject = (reason: VerifyReason, detail = ""): VerifyResult => ({ ok: false, reason, detail });

export function verifyReplay(replay: Replay, registry: GameRegistry, opts: VerifyOptions): VerifyResult {
  const def = registry.get(replay.game);
  if (def === undefined) return reject("unknown-game", replay.game);
  if (replay.engine !== engineId(def)) return reject("engine-mismatch", replay.engine);
  if (replay.tickRate !== def.tickRate) return reject("tick-rate-mismatch", String(replay.tickRate));
  if (replay.score > def.maxScore) return reject("score-above-max", String(replay.score));
  const key = parsePubkey(replay.player);
  if (!key.ok) return reject("invalid-player", key.error);
  const bytes = base64UrlDecode(replay.inputs);
  if (!bytes.ok) return reject("invalid-inputs", bytes.error);
  const events = decodeInputs(bytes.value);
  if (!events.ok) return reject("invalid-inputs", events.error);
  const seed = playerSeed(daySeed(replay.day, opts.appSalt), key.value);
  const run = simulate(def, seed, events.value, replay.ticks);
  if (!run.ok) return reject("replay-rejected", run.error);
  if (run.value.ticksRun !== replay.ticks) return reject("ticks-mismatch", String(run.value.ticksRun));
  if (run.value.ticksRun < def.maxTicks && !def.isOver(run.value.state)) return reject("incomplete");
  if (run.value.score !== replay.score) return reject("score-mismatch", String(run.value.score));
  if (run.value.stateHash !== replay.stateHash) return reject("state-hash-mismatch", run.value.stateHash);
  return { ok: true, score: run.value.score, stateHash: run.value.stateHash, ticks: run.value.ticksRun };
}
