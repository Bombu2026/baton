import { createRegistry, type GameDefinition, type GameModule, type GameRegistry } from "@baton/engine";
import { daysOf, type CalendarCycle, type CalendarEntry, type KeptEngine } from "./calendar";
import calendarTable from "./calendar.json";
import cycleTable from "./cycles.json";
import helicopterMoney, { helicopterMoneyHosted } from "./helicopter-money";
import passTheBaton, { passTheBatonHosted } from "./pass-the-baton";
import stackRanking, { stackRankingHosted } from "./stack-ranking";
import suggestionBox, { suggestionBoxHosted } from "./suggestion-box";
import { summarizeHeli } from "./helicopter-money/summary";
import { summarizePass } from "./pass-the-baton/summary";
import { summarizeStack } from "./stack-ranking/summary";
import { summarizeBox } from "./suggestion-box/summary";
import type { EndSummary, Summarize } from "./summary";

export type { CalendarCycle, CalendarEntry, CalendarSlot } from "./calendar";
export type { EndSummary } from "./summary";

// Registered games, each in its current version, with the same rules drawn for the site, which
// shows the start invitation and the result around the frame: no invite and no end card inside it,
// and an outro that stops on the game's closing beat. Adding a game is one import and one line
// here, then a cycle appended to cycles.json: it never moves a day already on the calendar.
const current: readonly KeptEngine[] = Object.freeze([
  { module: passTheBaton, hosted: passTheBatonHosted },
  { module: suggestionBox, hosted: suggestionBoxHosted },
  { module: helicopterMoney, hosted: helicopterMoneyHosted },
  { module: stackRanking, hosted: stackRankingHosted },
]);

export const games: readonly GameModule<unknown>[] = Object.freeze(current.map((engine) => engine.module));

export const registry: GameRegistry = createRegistry(games.map((game) => game.definition));

const byId: ReadonlyMap<string, GameModule<unknown>> = new Map(games.map((game) => [game.definition.id, game]));

export function getGame(id: string): GameModule<unknown> | undefined {
  return byId.get(id);
}

const hostedById: ReadonlyMap<string, GameModule<unknown>> = new Map(current.map((engine) => [engine.hosted.definition.id, engine.hosted]));

/** The current version of a game, drawn for the site. To play a day, use `hostedGameForDay`. */
export function getHostedGame(id: string): GameModule<unknown> | undefined {
  return hostedById.get(id);
}

// Each game's summary, typed against its own module so a state only ever meets its own reader.
function summaryOf<S>(module: GameModule<S>, summarize: Summarize<S>): readonly [string, Summarize<unknown>] {
  return [module.definition.id, (state) => summarize(state as S)];
}

const summaries: ReadonlyMap<string, Summarize<unknown>> = new Map([
  summaryOf(passTheBaton, summarizePass),
  summaryOf(suggestionBox, summarizeBox),
  summaryOf(helicopterMoney, summarizeHeli),
  summaryOf(stackRanking, summarizeStack),
]);

/** How a finished run of `id` ended, from its final state, or null for an unknown game. */
export function endSummary(id: string, state: unknown): EndSummary | null {
  return summaries.get(id)?.(state) ?? null;
}

// Rules that a calendar day still pins after its game moved on to a new version, each with its
// hosted twin. The old version leaves `current` for this list unchanged, and stays as long as one
// day or one cycle of the calendar names it.
const retired: readonly KeptEngine[] = Object.freeze([]);

/** Every engine the calendar may pin: the current version of each game, then the retired ones. */
export const engines: readonly GameModule<unknown>[] = Object.freeze([...current, ...retired].map((engine) => engine.module));

/** The game and engine of each UTC day (days since 1970-01-01), frozen. */
export const calendar: readonly CalendarEntry[] = Object.freeze(calendarTable.map((entry): CalendarEntry => Object.freeze({ ...entry })));

/** The days after the table, without end: each cycle loops from its first day until the next one starts. */
export const cycles: readonly CalendarCycle[] = Object.freeze(
  cycleTable.map((cycle): CalendarCycle => Object.freeze({ from: cycle.from, slots: Object.freeze(cycle.slots.map((slot) => Object.freeze({ ...slot }))) })),
);

const days = daysOf(calendar, cycles, [...current, ...retired]);

/** The game of a UTC day, in the version the calendar pins. Throws a RangeError for a day before the calendar. */
export function gameForDay(day: number): GameModule<unknown> {
  return days.gameForDay(day);
}

/** The game the site plays on a UTC day: the hosted twin of the engine the calendar pins. */
export function hostedGameForDay(day: number): GameModule<unknown> {
  return days.hostedGameForDay(day);
}

/** The rules a UTC day is ranked with: the engine the calendar pins. */
export function definitionForDay(day: number): GameDefinition<unknown> {
  return days.gameForDay(day).definition;
}

/** The registry a UTC day is ranked and verified with: the current games, the day's game in the engine the calendar pins. */
export function registryForDay(day: number): GameRegistry {
  const pinned = definitionForDay(day);
  return registry.get(pinned.id) === pinned ? registry : new Map([...registry, [pinned.id, pinned]]);
}
