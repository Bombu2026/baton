import { createRegistry, type GameModule, type GameRegistry } from "@baton/engine";
import helicopterMoney, { helicopterMoneyHosted } from "./helicopter-money";
import passTheBaton, { passTheBatonHosted } from "./pass-the-baton";
import stackRanking, { stackRankingHosted } from "./stack-ranking";
import suggestionBox, { suggestionBoxHosted } from "./suggestion-box";
import { summarizeHeli } from "./helicopter-money/summary";
import { summarizePass } from "./pass-the-baton/summary";
import { summarizeStack } from "./stack-ranking/summary";
import { summarizeBox } from "./suggestion-box/summary";
import type { EndSummary, Summarize } from "./summary";

export type { EndSummary } from "./summary";

// Registered games, in calendar order. Adding a game is one import and one line here.
export const games: readonly GameModule<unknown>[] = Object.freeze([
  passTheBaton,
  suggestionBox,
  helicopterMoney,
  stackRanking,
]);

export const registry: GameRegistry = createRegistry(games.map((game) => game.definition));

const byId: ReadonlyMap<string, GameModule<unknown>> = new Map(games.map((game) => [game.definition.id, game]));

export function getGame(id: string): GameModule<unknown> | undefined {
  return byId.get(id);
}

// The same games drawn for the site, which shows the start invitation and the result around the
// frame: no invite and no end card inside it, and an outro that stops on the game's closing beat.
const hostedById: ReadonlyMap<string, GameModule<unknown>> = new Map(
  ([passTheBatonHosted, suggestionBoxHosted, helicopterMoneyHosted, stackRankingHosted] as readonly GameModule<unknown>[]).map((game) => [game.definition.id, game]),
);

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

// Rotation by UTC day number (days since 1970-01-01): day N plays games[N mod count].
export function gameForDay(day: number): GameModule<unknown> {
  if (!Number.isSafeInteger(day) || day < 0) throw new RangeError(`gameForDay: day ${day} is not a non-negative integer`);
  const game = games[day % games.length];
  if (game === undefined) throw new Error("gameForDay: no game is registered");
  return game;
}
