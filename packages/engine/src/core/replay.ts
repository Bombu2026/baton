import { base64UrlEncode } from "./base64url";
import { isBase58 } from "./base58";
import { utf8 } from "./bytes";
import { engineId, type GameDefinition } from "./game";
import { encodeInputs, MAX_TICK, type InputEvent } from "./inputs";
import { err, ok, type Result } from "./result";

export interface Replay {
  readonly format: 1;
  readonly engine: string;
  readonly game: string;
  readonly day: number;
  readonly player: string;
  readonly tickRate: number;
  readonly ticks: number;
  readonly inputs: string;
  readonly score: number;
  readonly stateHash: string;
}

export type ReplayParseCode =
  | "too-large"
  | "invalid-json"
  | "not-object"
  | "missing-field"
  | "unknown-field"
  | "invalid-field"
  | "unsupported-format"
  | "non-canonical";

export interface ReplayParseError {
  readonly code: ReplayParseCode;
  readonly field: string;
}

export const MAX_REPLAY_BYTES = 65_536;
export const MAX_SCORE_VALUE = 0x7fffffff;
const MAX_TICK_RATE = 1000;

const FIELDS = [
  "format", "engine", "game", "day", "player", "tickRate", "ticks", "inputs", "score", "stateHash",
] as const;
type Field = (typeof FIELDS)[number];

const ENGINE_PATTERN = /^[\x21-\x7e]{1,128}$/;
const GAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;
const HASH_PATTERN = /^[0-9a-f]{64}$/;
const MIN_PLAYER_CHARS = 32;
const MAX_PLAYER_CHARS = 44;

const intIn = (min: number, max: number) => (v: unknown): boolean =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const matches = (pattern: RegExp) => (v: unknown): boolean => typeof v === "string" && pattern.test(v);

const VALIDATORS: Readonly<Record<Exclude<Field, "format">, (v: unknown) => boolean>> = {
  engine: matches(ENGINE_PATTERN),
  game: matches(GAME_PATTERN),
  day: intIn(0, 0xffffffff),
  player: (v) =>
    typeof v === "string" && v.length >= MIN_PLAYER_CHARS && v.length <= MAX_PLAYER_CHARS && isBase58(v),
  tickRate: intIn(1, MAX_TICK_RATE),
  ticks: intIn(0, MAX_TICK),
  inputs: matches(BASE64URL_PATTERN),
  score: intIn(0, MAX_SCORE_VALUE),
  stateHash: matches(HASH_PATTERN),
};

const fail = (code: ReplayParseCode, field = ""): Result<never, ReplayParseError> => err({ code, field });

function parseText(text: string): Result<unknown, ReplayParseError> {
  if (text.length > MAX_REPLAY_BYTES || utf8(text).length > MAX_REPLAY_BYTES) return fail("too-large");
  try {
    const value: unknown = JSON.parse(text);
    return ok(value);
  } catch {
    return fail("invalid-json");
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function readFields(source: Record<string, unknown>): Result<Record<Field, unknown>, ReplayParseError> {
  for (const key of Reflect.ownKeys(source)) {
    if (typeof key !== "string" || !(FIELDS as readonly string[]).includes(key)) {
      return fail("unknown-field", String(key));
    }
  }
  const values: Partial<Record<Field, unknown>> = {};
  for (const field of FIELDS) {
    if (!Object.hasOwn(source, field)) return fail("missing-field", field);
    values[field] = source[field];
  }
  return ok(values as Record<Field, unknown>);
}

export function parseReplay(input: unknown): Result<Replay, ReplayParseError> {
  const raw = typeof input === "string" ? parseText(input) : ok(input);
  if (!raw.ok) return raw;
  if (!isPlainObject(raw.value)) return fail("not-object");
  const read = readFields(raw.value);
  if (!read.ok) return read;
  const v = read.value;
  if (v.format !== 1) return fail("unsupported-format", "format");
  for (const field of FIELDS) {
    if (field !== "format" && !VALIDATORS[field](v[field])) return fail("invalid-field", field);
  }
  const replay = Object.freeze({ ...v, format: 1 }) as Replay;
  const canonical = serializeReplay(replay);
  if (utf8(canonical).length > MAX_REPLAY_BYTES) return fail("too-large");
  // One run, one text: duplicate keys, other key orders, spacing or number spellings would give
  // the same run several ids, and parsers that disagree on them several readings.
  if (typeof input === "string" && input !== canonical) return fail("non-canonical");
  return ok(replay);
}

export function serializeReplay(replay: Replay): string {
  return JSON.stringify({
    format: replay.format,
    engine: replay.engine,
    game: replay.game,
    day: replay.day,
    player: replay.player,
    tickRate: replay.tickRate,
    ticks: replay.ticks,
    inputs: replay.inputs,
    score: replay.score,
    stateHash: replay.stateHash,
  });
}

export interface RunRecord {
  readonly day: number;
  readonly player: string;
  readonly events: readonly InputEvent[];
  readonly ticks: number;
  readonly score: number;
  readonly stateHash: string;
}

export function createReplay(def: GameDefinition<unknown>, run: RunRecord): Replay {
  return {
    format: 1,
    engine: engineId(def),
    game: def.id,
    day: run.day,
    player: run.player,
    tickRate: def.tickRate,
    ticks: run.ticks,
    inputs: base64UrlEncode(encodeInputs(run.events)),
    score: run.score,
    stateHash: run.stateHash,
  };
}
