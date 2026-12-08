import { describe, expect, test } from "bun:test";
import { simulate, sha256, utf8, type InputEvent } from "@baton/engine";
import { gamesFromModule, registryFromModule } from "@baton/verifier";
import * as gamesModule from "./index";
import { endSummary, gameForDay, games, getGame, getHostedGame, registry } from "./index";
import passTheBaton from "./pass-the-baton";
import { perfectBot } from "./pass-the-baton/bot";

const SEED = sha256(utf8("games-index/summary"));

function finalState(id: string, events: readonly InputEvent[]): unknown {
  const game = getGame(id)!.definition;
  let state = game.init(SEED);
  let next = 0;
  for (let tick = 0; tick < game.maxTicks && !game.isOver(state); tick++) {
    const from = next;
    while (next < events.length && events[next]!.tick === tick) next++;
    state = game.step(state, events.slice(from, next));
  }
  return state;
}

describe("games index", () => {
  test("registers Pass the Baton first, with unique ids", () => {
    const ids = games.map((game) => game.definition.id);
    expect(ids[0]).toBe("pass-the-baton");
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("builds the registry from the same definitions", () => {
    expect(registry.size).toBe(games.length);
    for (const game of games) expect(registry.get(game.definition.id)).toBe(game.definition);
  });

  test("finds a game by id and returns undefined for an unknown one", () => {
    expect(getGame("pass-the-baton")).toBe(passTheBaton);
    expect(getGame("payroll-admin")).toBeUndefined();
  });

  test("rotates through every game, one per day", () => {
    const week = Array.from({ length: games.length }, (_, day) => gameForDay(day));
    expect(new Set(week).size).toBe(games.length);
    expect(gameForDay(20_794 + games.length)).toBe(gameForDay(20_794));
  });

  test("refuses a day that is not a non-negative integer", () => {
    expect(() => gameForDay(-1)).toThrow(RangeError);
    expect(() => gameForDay(1.5)).toThrow(RangeError);
  });

  test("serves the site's hosted modules with the very same rules, inputs and titles", () => {
    for (const game of games) {
      const hosted = getHostedGame(game.definition.id);
      expect(hosted?.definition).toBe(game.definition);
      expect(hosted?.attachInput).toBe(game.attachInput);
      expect(hosted?.meta).toBe(game.meta);
      expect(hosted?.createRenderer).not.toBe(game.createRenderer);
      expect(hosted!.createRenderer().outroMs).toBeLessThan(game.createRenderer().outroMs ?? 0);
    }
    expect(getHostedGame("payroll-admin")).toBeUndefined();
  });

  test("tells how a run ended from its final state", () => {
    const perfect = perfectBot(SEED);
    const done = simulate(passTheBaton.definition, SEED, perfect.events, perfect.ticks);
    expect(done.ok).toBe(true);
    expect(endSummary("pass-the-baton", finalState("pass-the-baton", perfect.events))).toEqual({
      headline: "Shift complete",
      facts: ["24 of 24 perfect", "best streak 24", "0 drops"],
    });
    expect(endSummary("pass-the-baton", finalState("pass-the-baton", []))?.headline).toBe("Time's up");
    const crashed = endSummary("helicopter-money", finalState("helicopter-money", []));
    expect(crashed?.headline).toMatch(/^Hit the (floor|ceiling)$|^Hit a partition$/);
    expect(crashed?.facts[0]).toBe("0 of 48 gaps");
    expect(endSummary("stack-ranking", finalState("stack-ranking", []))?.facts).toEqual(["0 rows filed", expect.stringMatching(/batons?$/)]);
    expect(endSummary("suggestion-box", finalState("suggestion-box", []))).toEqual({ headline: "Review complete", facts: ["0 clean", "0 on the rim", "12 missed"] });
    expect(endSummary("payroll-admin", {})).toBeNull();
  });

  test("loads in the verifier CLI the same way", () => {
    const loaded = registryFromModule(gamesModule);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) expect([...loaded.value.keys()]).toEqual([...registry.keys()]);
  });

  test("gives the verifier its calendar, so the ranking never picks the game itself", () => {
    const loaded = gamesFromModule(gamesModule);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    for (let day = 20_794; day < 20_794 + 2 * games.length; day++) {
      expect(loaded.value.gameForDay(day)).toBe(gameForDay(day).definition.id);
    }
  });
});
