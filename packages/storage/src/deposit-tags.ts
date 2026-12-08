import { err, MAX_LINK_BYTES, MAX_REPLAY_BYTES, ok, type Result } from "@baton/engine";
import type { Tag } from "./avro-tags";
import { DEPOSIT_KINDS, isNetwork, type DepositKind, type Network } from "./types";

export const APP_NAME = "baton";
export const CONTENT_TYPE = "application/json";

export const TAG = {
  app: "App-Name",
  contentType: "Content-Type",
  format: "Baton-Format",
  network: "Baton-Network",
  kind: "Baton-Type",
  day: "Baton-Day",
  game: "Baton-Game",
  digest: "Baton-Digest",
  nonce: "Baton-Nonce",
} as const;

export const FORMATS: Readonly<Record<DepositKind, string>> = { replay: "baton.replay.v1", link: "baton.link.v1" };

/** The largest data the verifier reads for each kind: the limits of the run and link formats. */
export const MAX_DATA_BYTES: Readonly<Record<DepositKind, number>> = { replay: MAX_REPLAY_BYTES, link: MAX_LINK_BYTES };

/** What the tags of one deposit say. `digest` is the hex SHA-256 of the data; `nonce` its proof of work. */
export interface DepositLabel {
  readonly network: Network;
  readonly kind: DepositKind;
  readonly day: number;
  /** The game of a run; null for a link. */
  readonly game: string | null;
  readonly digest: string;
  readonly nonce: number;
}

export type LabelProblem = "tag-names" | "app-name" | "content-type" | "type" | "format" | "network" | "day" | "game" | "digest" | "nonce";

export interface TagFilter {
  readonly name: string;
  readonly values: readonly string[];
}

// The game pattern of the run format, so a tag can always be compared with the run it labels.
const GAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/;
const U32_PATTERN = /^(0|[1-9][0-9]{0,9})$/;
const MAX_U32 = 0xffffffff;

const REPLAY_NAMES = [TAG.app, TAG.contentType, TAG.format, TAG.network, TAG.kind, TAG.day, TAG.game, TAG.digest, TAG.nonce] as const;
const LINK_NAMES = REPLAY_NAMES.filter((name) => name !== TAG.game);
const KIND_INDEX = REPLAY_NAMES.indexOf(TAG.kind);

const isU32 = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= MAX_U32;
const isKind = (value: string): value is DepositKind => (DEPOSIT_KINDS as readonly string[]).includes(value);

function readU32(text: string): number | null {
  if (!U32_PATTERN.test(text)) return null;
  const n = Number(text);
  return n <= MAX_U32 ? n : null;
}

function labelProblem(label: DepositLabel): LabelProblem | null {
  if (!isKind(label.kind)) return "type";
  if (!isNetwork(label.network)) return "network";
  if (!isU32(label.day)) return "day";
  const gameOk = label.kind === "replay" ? label.game !== null && GAME_PATTERN.test(label.game) : label.game === null;
  if (!gameOk) return "game";
  if (!DIGEST_PATTERN.test(label.digest)) return "digest";
  return isU32(label.nonce) ? null : "nonce";
}

/** The tags of a deposit, always the same names in the same order. Throws on a label it could not read back. */
export function depositTags(label: DepositLabel): readonly Tag[] {
  const problem = labelProblem(label);
  if (problem !== null) throw new RangeError(`depositTags: invalid ${problem}`);
  const head: Tag[] = [
    { name: TAG.app, value: APP_NAME },
    { name: TAG.contentType, value: CONTENT_TYPE },
    { name: TAG.format, value: FORMATS[label.kind] },
    { name: TAG.network, value: label.network },
    { name: TAG.kind, value: label.kind },
    { name: TAG.day, value: String(label.day) },
  ];
  const game: Tag[] = label.game === null ? [] : [{ name: TAG.game, value: label.game }];
  return Object.freeze([...head, ...game, { name: TAG.digest, value: label.digest }, { name: TAG.nonce, value: String(label.nonce) }]);
}

/** Strict reading: the exact names in the exact order, and each value in its one spelling. */
export function readDepositTags(tags: readonly Tag[]): Result<DepositLabel, LabelProblem> {
  const kind = tags[KIND_INDEX]?.value ?? "";
  const names: readonly string[] = kind === "link" ? LINK_NAMES : REPLAY_NAMES;
  if (tags.length !== names.length || names.some((name, i) => tags[i]!.name !== name)) return err("tag-names");
  const value = (name: string): string => tags[names.indexOf(name)]!.value;
  if (value(TAG.app) !== APP_NAME) return err("app-name");
  if (value(TAG.contentType) !== CONTENT_TYPE) return err("content-type");
  if (!isKind(kind)) return err("type");
  if (value(TAG.format) !== FORMATS[kind]) return err("format");
  const network = value(TAG.network);
  if (!isNetwork(network)) return err("network");
  const day = readU32(value(TAG.day));
  if (day === null) return err("day");
  const game = kind === "replay" ? value(TAG.game) : null;
  if (game !== null && !GAME_PATTERN.test(game)) return err("game");
  const digest = value(TAG.digest);
  if (!DIGEST_PATTERN.test(digest)) return err("digest");
  const nonce = readU32(value(TAG.nonce));
  if (nonce === null) return err("nonce");
  return ok({ network, kind, day, game, digest, nonce });
}

/** The GraphQL tag filter for one day of one kind on one network. */
export function dayFilter(network: Network, kind: DepositKind, day: number): readonly TagFilter[] {
  return [
    { name: TAG.app, values: [APP_NAME] },
    { name: TAG.network, values: [network] },
    { name: TAG.kind, values: [kind] },
    { name: TAG.day, values: [String(day)] },
  ];
}
