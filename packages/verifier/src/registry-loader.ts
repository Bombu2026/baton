import { engineId, err, ok, type GameDefinition, type GameRegistry, type Result } from "@baton/engine";
import type { GameCalendar } from "./rank-types";

export const GAMES_SPECIFIER = "@baton/games";

export type Importer = (specifier: string) => Promise<unknown>;

const NUMERIC_FIELDS = ["version", "tickRate", "maxTicks", "maxScore", "minEventGapTicks", "maxEvents"] as const;
const METHODS = ["init", "step", "isOver", "score", "serialize"] as const;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function isGameDefinition(value: unknown): value is GameDefinition<unknown> {
  if (!isObject(value) || typeof value.id !== "string") return false;
  return NUMERIC_FIELDS.every((f) => Number.isInteger(value[f])) && METHODS.every((m) => typeof value[m] === "function");
}

function definitionOf(item: unknown): unknown {
  return isObject(item) && "definition" in item ? item.definition : item;
}

function collect(definitions: readonly unknown[]): Result<GameRegistry, string> {
  const registry = new Map<string, GameDefinition<unknown>>();
  for (const candidate of definitions) {
    if (!isGameDefinition(candidate)) return err(`${GAMES_SPECIFIER}: an entry is not a game definition`);
    if (registry.has(candidate.id)) return err(`${GAMES_SPECIFIER}: duplicate game id "${candidate.id}"`);
    registry.set(candidate.id, candidate);
  }
  return ok(registry);
}

// Accepts `registry` (Map id -> GameDefinition), or `games` (GameModule[] or GameDefinition[]),
// on the module itself or on its default export.
export function registryFromModule(mod: unknown): Result<GameRegistry, string> {
  if (!isObject(mod)) return err(`${GAMES_SPECIFIER} did not load as a module`);
  if (mod.registry instanceof Map) return collect([...mod.registry.values()]);
  if (Array.isArray(mod.games)) return collect(mod.games.map(definitionOf));
  if (isObject(mod.default)) return registryFromModule(mod.default);
  return err(`${GAMES_SPECIFIER} exports neither "registry" nor "games"`);
}

export interface LoadedGames {
  readonly registry: GameRegistry;
  readonly gameForDay: GameCalendar;
}

function idOf(value: unknown): string {
  const def = definitionOf(value);
  if (typeof def === "string") return def;
  if (isObject(def) && typeof def.id === "string") return def.id;
  throw new Error(`${GAMES_SPECIFIER}: gameForDay returned neither a game nor a game id`);
}

function calendarOf(mod: Record<string, unknown>): GameCalendar | null {
  const source = typeof mod.gameForDay === "function" ? mod.gameForDay : isObject(mod.default) ? mod.default.gameForDay : undefined;
  if (typeof source !== "function") return null;
  return (day) => idOf(source(day));
}

/** A day of the frozen calendar: the game played that day and the exact engine it is played with. */
export interface CalendarEntry {
  readonly day: number;
  readonly game: string;
  readonly engine: string;
}

const isCalendarEntry = (value: unknown): value is CalendarEntry =>
  isObject(value) && Number.isSafeInteger(value.day) && Number(value.day) >= 0 && typeof value.game === "string" && typeof value.engine === "string";

// A day outside the table, or whose engine the registry no longer holds, is refused rather than
// ranked against another game or another version of the rules.
function pinnedCalendar(table: unknown, registry: GameRegistry): Result<GameCalendar, string> {
  if (!Array.isArray(table)) return err(`${GAMES_SPECIFIER}: "calendar" must list the days`);
  const days = new Map<number, CalendarEntry>();
  for (const entry of table) {
    if (!isCalendarEntry(entry)) return err(`${GAMES_SPECIFIER}: each calendar entry needs a day, a game and an engine`);
    if (days.has(entry.day)) return err(`${GAMES_SPECIFIER}: day ${entry.day} appears twice in the calendar`);
    days.set(entry.day, entry);
  }
  return ok((day) => {
    const entry = days.get(day);
    if (entry === undefined) throw new Error(`calendar: day ${day} has no entry, so it is not ranked`);
    const def = registry.get(entry.game);
    const held = def === undefined ? "no such game" : engineId(def);
    if (held !== entry.engine) throw new Error(`calendar: day ${day} pins ${entry.engine}, the games module holds ${held}`);
    return entry.game;
  });
}

const tableOf = (mod: Record<string, unknown>): unknown => ("calendar" in mod ? mod.calendar : isObject(mod.default) ? mod.default.calendar : undefined);

// The registry and the calendar come from the same module, so the ranking never picks its own game.
// A frozen `calendar` table wins over the `gameForDay` rotation, which adding a game shifts.
export function gamesFromModule(mod: unknown): Result<LoadedGames, string> {
  const registry = registryFromModule(mod);
  if (!registry.ok) return registry;
  const table = isObject(mod) ? tableOf(mod) : undefined;
  if (table !== undefined) {
    const pinned = pinnedCalendar(table, registry.value);
    return pinned.ok ? ok({ registry: registry.value, gameForDay: pinned.value }) : pinned;
  }
  const gameForDay = isObject(mod) ? calendarOf(mod) : null;
  if (gameForDay === null) return err(`${GAMES_SPECIFIER} exports no "gameForDay" calendar`);
  return ok({ registry: registry.value, gameForDay });
}

export async function loadGames(importer: Importer, specifier = GAMES_SPECIFIER): Promise<Result<LoadedGames, string>> {
  let mod: unknown;
  try {
    mod = await importer(specifier);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    return err(`cannot load ${specifier} (${reason}). The games package is missing: create packages/games/src/index.ts exporting "games" and "gameForDay".`);
  }
  return gamesFromModule(mod);
}
