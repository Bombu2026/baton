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
  /** The games as the calendar pins them for `day`: the registry holds that day's engine, even a retired one. */
  readonly forDay?: (day: number) => LoadedGames;
}

/** Games loaded with their frozen calendar, so `forDay` is always there. */
export interface PinnedGames extends LoadedGames {
  readonly forDay: (day: number) => PinnedGames;
}

/** The game played on a slot of the calendar and the exact engine it is played with. */
export interface CalendarSlot {
  readonly game: string;
  readonly engine: string;
}

/** A day of the frozen calendar: the game played that day and the exact engine it is played with. */
export interface CalendarEntry extends CalendarSlot {
  readonly day: number;
}

/** From day `from` on, until the next cycle starts, the days loop over `slots` in order. */
export interface CalendarCycle {
  readonly from: number;
  readonly slots: readonly CalendarSlot[];
}

interface Days {
  readonly table: ReadonlyMap<number, CalendarSlot>;
  readonly cycles: readonly CalendarCycle[];
}
type Engines = ReadonlyMap<string, GameDefinition<unknown>>;

const isCalendarSlot = (value: unknown): value is CalendarSlot => isObject(value) && typeof value.game === "string" && typeof value.engine === "string";
const isCalendarEntry = (value: unknown): value is CalendarEntry =>
  isObject(value) && Number.isSafeInteger(value.day) && Number(value.day) >= 0 && isCalendarSlot(value);
const isCalendarCycle = (value: unknown): value is CalendarCycle =>
  isObject(value) && Number.isSafeInteger(value.from) && Array.isArray(value.slots) && value.slots.length > 0 && value.slots.every(isCalendarSlot);

function tableOf(table: unknown): Result<ReadonlyMap<number, CalendarSlot>, string> {
  if (!Array.isArray(table)) return err(`${GAMES_SPECIFIER}: "calendar" must list the days`);
  const days = new Map<number, CalendarEntry>();
  for (const entry of table as readonly unknown[]) {
    if (!isCalendarEntry(entry)) return err(`${GAMES_SPECIFIER}: each calendar entry needs a day, a game and an engine`);
    if (days.has(entry.day)) return err(`${GAMES_SPECIFIER}: day ${entry.day} appears twice in the calendar`);
    days.set(entry.day, entry);
  }
  return ok(days);
}

// Each cycle starts after the last day of the table and after the cycle before it, so a new cycle
// only ever takes over days from its own start on.
function cyclesOf(listed: unknown, table: ReadonlyMap<number, CalendarSlot>): Result<readonly CalendarCycle[], string> {
  if (listed === undefined) return ok([]);
  if (!Array.isArray(listed)) return err(`${GAMES_SPECIFIER}: "cycles" must list the cycles`);
  let floor = [...table.keys()].reduce((last, day) => Math.max(last, day), -1);
  const cycles: CalendarCycle[] = [];
  for (const cycle of listed as readonly unknown[]) {
    if (!isCalendarCycle(cycle)) return err(`${GAMES_SPECIFIER}: each cycle needs a first day and at least one slot with a game and an engine`);
    if (cycle.from <= floor) return err(`${GAMES_SPECIFIER}: a cycle starts on day ${cycle.from}, not after day ${floor}`);
    floor = cycle.from;
    cycles.push(Object.freeze({ from: cycle.from, slots: Object.freeze(cycle.slots.map(({ game, engine }) => Object.freeze({ game, engine }))) }));
  }
  return ok(Object.freeze(cycles));
}

function daysOf(table: unknown, listed: unknown): Result<Days, string> {
  const days = tableOf(table);
  if (!days.ok) return days;
  const cycles = cyclesOf(listed, days.value);
  if (!cycles.ok) return cycles;
  return ok({ table: days.value, cycles: cycles.value });
}

// The current engines, plus the retired versions the module still exports as `engines`.
function enginesOf(listed: unknown, registry: GameRegistry): Result<Engines, string> {
  if (listed !== undefined && !Array.isArray(listed)) return err(`${GAMES_SPECIFIER}: "engines" must list games or game definitions`);
  const extra: readonly unknown[] = listed === undefined ? [] : (listed as readonly unknown[]).map(definitionOf);
  const kept = new Map<string, GameDefinition<unknown>>();
  for (const candidate of [...registry.values(), ...extra]) {
    if (!isGameDefinition(candidate)) return err(`${GAMES_SPECIFIER}: an engine is not a game definition`);
    const id = engineId(candidate);
    const held = kept.get(id);
    if (held !== undefined && held !== candidate) return err(`${GAMES_SPECIFIER}: two rule sets claim the engine ${id}`);
    kept.set(id, candidate);
  }
  return ok(kept);
}

function cycleSlot(cycles: readonly CalendarCycle[], day: number): CalendarSlot | undefined {
  for (let index = cycles.length - 1; index >= 0; index--) {
    const cycle = cycles[index]!;
    if (cycle.from <= day) return cycle.slots[(day - cycle.from) % cycle.slots.length];
  }
  return undefined;
}

function entryOf(days: Days, day: number): CalendarSlot {
  const entry = Number.isSafeInteger(day) ? (days.table.get(day) ?? cycleSlot(days.cycles, day)) : undefined;
  if (entry === undefined) throw new Error(`calendar: day ${day} has no entry, so it is not ranked`);
  return entry;
}

// A day whose pinned engine the registry does not hold is refused, never ranked against another
// game or another version of the rules.
const calendarOver =
  (days: Days, registry: GameRegistry): GameCalendar =>
  (day) => {
    const entry = entryOf(days, day);
    const def = registry.get(entry.game);
    const held = def === undefined ? "no such game" : engineId(def);
    if (held !== entry.engine) throw new Error(`calendar: day ${day} pins ${entry.engine}, the games module holds ${held}`);
    return entry.game;
  };

function pinnedGames(days: Days, current: GameRegistry, engines: Engines): PinnedGames {
  const over = (registry: GameRegistry): PinnedGames => ({ registry, gameForDay: calendarOver(days, registry), forDay });
  function forDay(day: number): PinnedGames {
    const entry = entryOf(days, day);
    const def = engines.get(entry.engine);
    if (def === undefined || def.id !== entry.game) throw new Error(`calendar: day ${day} pins ${entry.engine}, which the games module no longer keeps`);
    return over(new Map([...current, [entry.game, def]]));
  }
  return over(current);
}

const exported = (mod: Record<string, unknown>, name: string): unknown => (name in mod ? mod[name] : isObject(mod.default) ? mod.default[name] : undefined);

// The registry, the frozen calendar and its cycles come from the same module, so the ranking never
// picks its own game. There is no fallback on a `gameForDay` rotation: adding a game would shift it.
// A cycle pins engines, not the order of the games, so adding a game shifts no day.
export function gamesFromModule(mod: unknown): Result<PinnedGames, string> {
  if (!isObject(mod)) return err(`${GAMES_SPECIFIER} did not load as a module`);
  const registry = registryFromModule(mod);
  if (!registry.ok) return registry;
  const table = exported(mod, "calendar");
  if (table === undefined) return err(`${GAMES_SPECIFIER} exports no frozen "calendar": the day's game never comes from a rotation`);
  const days = daysOf(table, exported(mod, "cycles"));
  if (!days.ok) return days;
  const engines = enginesOf(exported(mod, "engines"), registry.value);
  if (!engines.ok) return engines;
  return ok(pinnedGames(days.value, registry.value, engines.value));
}

export async function loadGames(importer: Importer, specifier = GAMES_SPECIFIER): Promise<Result<PinnedGames, string>> {
  let mod: unknown;
  try {
    mod = await importer(specifier);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    return err(`cannot load ${specifier} (${reason}). The games package is missing: create packages/games/src/index.ts exporting "games" and "calendar".`);
  }
  return gamesFromModule(mod);
}
