import { describe, expect, test } from "bun:test";
import { verifyReplay } from "../src/core/verify";
import { createReplay, type Replay } from "../src/core/replay";
import { createRegistry } from "../src/core/game";
import { simulate } from "../src/core/simulate";
import { encodeInputs } from "../src/core/inputs";
import { base64UrlEncode } from "../src/core/base64url";
import { base58Encode } from "../src/core/base58";
import { isOnCurve, parsePubkey } from "../src/core/pubkey";
import { APP_SALT_DEV, daySeed, playerSeed } from "../src/core/seeds";
import { sha256 } from "../src/core/sha256";
import { utf8 } from "../src/core/bytes";
import { toyGame } from "../src/testing/toy-game";
import { toyBot } from "../src/testing/toy-bot";
import { testPlayer } from "../src/testing/players";
import { probeGame } from "./probe-game";
import { unwrap } from "./helpers";

const DAY = 20_794;
const registry = createRegistry([toyGame, probeGame(30)]);
const opts = { appSalt: APP_SALT_DEV };

function honestReplay(player: string, day = DAY): Replay {
  const seed = playerSeed(daySeed(day, APP_SALT_DEV), unwrap(parsePubkey(player)));
  const bot = toyBot(seed, sha256(utf8(`bot/${player}`)), 90);
  const run = unwrap(simulate(toyGame, seed, bot.events, bot.ticks));
  return createReplay(toyGame, { day, player, events: bot.events, ticks: run.ticksRun, score: run.score, stateHash: run.stateHash });
}

const reasonOf = (replay: Replay, salt = APP_SALT_DEV): string => {
  const result = verifyReplay(replay, registry, { appSalt: salt });
  return result.ok ? "ok" : result.reason;
};

function offCurveKey(): string {
  for (let i = 0; ; i++) {
    const bytes = sha256(utf8(`off/${i}`));
    if (!isOnCurve(bytes)) return base58Encode(bytes);
  }
}

describe("verifyReplay", () => {
  const honest = honestReplay(testPlayer(0));

  test("accepts an honest replay and returns its score and hash", () => {
    expect(honest.score).toBeGreaterThan(5);
    const result = verifyReplay(honest, registry, opts);
    expect(result).toEqual({ ok: true, score: honest.score, stateHash: honest.stateHash, ticks: 600 });
  });

  test("rejects an inflated score", () => {
    expect(reasonOf({ ...honest, score: honest.score + 1 })).toBe("score-mismatch");
  });

  test("rejects a score above maxScore before replaying", () => {
    expect(reasonOf({ ...honest, score: toyGame.maxScore + 1 })).toBe("score-above-max");
  });

  test("rejects a forged stateHash", () => {
    const forged = honest.stateHash.startsWith("0") ? `1${honest.stateHash.slice(1)}` : `0${honest.stateHash.slice(1)}`;
    expect(reasonOf({ ...honest, stateHash: forged })).toBe("state-hash-mismatch");
  });

  test("rejects a replay copied under another player: the seed changes", () => {
    expect(reasonOf({ ...honest, player: testPlayer(1) })).toBe("score-mismatch");
  });

  test("rejects a replay moved to another day or verified with another salt", () => {
    expect(reasonOf({ ...honest, day: DAY + 1 })).toBe("score-mismatch");
    expect(reasonOf(honest, sha256(utf8("other-salt")))).toBe("score-mismatch");
  });

  test("rejects an unknown game, a wrong engine version and a wrong tick rate", () => {
    expect(reasonOf({ ...honest, game: "snake" })).toBe("unknown-game");
    expect(reasonOf({ ...honest, engine: "toy-taps@2" })).toBe("engine-mismatch");
    expect(reasonOf({ ...honest, tickRate: 30 })).toBe("tick-rate-mismatch");
  });

  test("rejects an off-curve or malformed player key", () => {
    const result = verifyReplay({ ...honest, player: offCurveKey() }, registry, opts);
    expect(result).toEqual({ ok: false, reason: "invalid-player", detail: "off-curve" });
    expect(reasonOf({ ...honest, player: "1".repeat(40) })).toBe("invalid-player");
  });

  test("rejects undecodable inputs", () => {
    expect(reasonOf({ ...honest, inputs: "Zh" })).toBe("invalid-inputs");
    expect(reasonOf({ ...honest, inputs: base64UrlEncode(new Uint8Array([0x80])) })).toBe("invalid-inputs");
  });

  test("rejects inputs that break the game limits", () => {
    const tooDense = base64UrlEncode(encodeInputs([
      { tick: 10, code: 1, x: 0, y: 0 },
      { tick: 11, code: 1, x: 0, y: 0 },
    ]));
    const result = verifyReplay({ ...honest, inputs: tooDense }, registry, opts);
    expect(result).toEqual({ ok: false, reason: "replay-rejected", detail: "event-gap" });
    expect(reasonOf({ ...honest, ticks: 601 })).toBe("replay-rejected");
  });

  test("rejects a game stopped before its end", () => {
    expect(reasonOf({ ...honest, ticks: 300, inputs: "" })).toBe("incomplete");
  });

  test("rejects a tick count that disagrees with the end of the game", () => {
    const player = testPlayer(2);
    const seed = playerSeed(daySeed(DAY, APP_SALT_DEV), unwrap(parsePubkey(player)));
    const probe = probeGame(30);
    const run = unwrap(simulate(probe, seed, [], 50));
    const replay = createReplay(probe, { day: DAY, player, events: [], ticks: 50, score: run.score, stateHash: run.stateHash });
    expect(reasonOf(replay)).toBe("ticks-mismatch");
    expect(reasonOf({ ...replay, ticks: 30 })).toBe("ok");
  });
});
