export { err, ok, type Result } from "./core/result";
export { concatBytes, fromHex, toHex, u32le, utf8, type HexError } from "./core/bytes";
export { base64UrlDecode, base64UrlEncode, type Base64UrlError } from "./core/base64url";
export { sha256 } from "./core/sha256";
export { rngFromSeed, rngInt, rngNext, shuffle, type RngDraw, type RngState } from "./core/rng";
export { base58Decode, base58Encode, isBase58, type Base58Error } from "./core/base58";
export { isOnCurve, parsePubkey, PUBKEY_BYTES, type PubkeyError } from "./core/pubkey";
export {
  decodeInputs,
  encodeInputs,
  isValidEvent,
  MAX_CODE,
  MAX_COORD,
  MAX_TICK,
  MIN_COORD,
  type InputDecodeError,
  type InputEvent,
} from "./core/inputs";
export { APP_SALT_DEV, dayFromUnixSeconds, daySeed, playerSeed } from "./core/seeds";
export { createRegistry, engineId, stateHash, type GameDefinition, type GameRegistry } from "./core/game";
export { checkEvents, simulate, type SimulateError, type SimulationResult } from "./core/simulate";
export {
  createReplay,
  MAX_REPLAY_BYTES,
  parseReplay,
  serializeReplay,
  type Replay,
  type ReplayParseCode,
  type ReplayParseError,
  type RunRecord,
} from "./core/replay";
export { verifyReplay, type VerifyOptions, type VerifyReason, type VerifyResult } from "./core/verify";
export {
  LINK_SIGNATURE_BYTES,
  linkMessage,
  MAX_LINK_BYTES,
  parseLink,
  serializeLink,
  type LinkParseCode,
  type LinkParseError,
  type WalletLink,
} from "./core/link";
export { LOGICAL_HEIGHT, LOGICAL_WIDTH, MAX_STEPS_PER_FRAME } from "./host/constants";
export type { EmitInput, GameMeta, GameModule, GameRenderer, RenderFrame } from "./host/types";
export { stepsDue, type StepsDue } from "./host/clock";
export { fitViewport, toLogicalPoint, type Viewport } from "./host/viewport";
export { EMPTY_GATE, gateInput, type GateLimits, type InputGate } from "./host/input-gate";
export { runGame, type FrameClock, type RunGameOptions, type RunResult } from "./host/run-game";
export { buildReplay } from "./host/build-replay";
export * from "./host/juice/index";
