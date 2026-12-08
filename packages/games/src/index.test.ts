import { describe, expect, test } from "bun:test";
import { simulate, sha256, utf8, type InputEvent } from "@baton/engine";
import { gamesFromModule, registryFromModule } from "@baton/verifier";
import * as gamesModule from "./index";
import { calendar, definitionForDay, endSummary, gameForDay, games, getGame, getHostedGame, hostedGameForDay, registry, registryForDay } from "./index";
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

  test("reads the day's game from the frozen calendar, not from the order of the games", () => {
    for (const entry of calendar.slice(0, 2 * games.length)) expect(gameForDay(entry.day).definition.id).toBe(entry.game);
    expect(new Set(calendar.slice(0, games.length).map((entry) => entry.game)).size).toBe(games.length);
    expect(() => gameForDay(0)).toThrow("gameForDay: day 0 is not on the calendar");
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

  test("gives the verifier its frozen calendar and its cycles, so the ranking never picks the game itself", () => {
    const loaded = gamesFromModule(gamesModule);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const last = calendar.at(-1)?.day ?? 0;
    const days = [...calendar.map((entry) => entry.day), last + 1, last + 2, last + 3, last + 4, last + 36_525];
    const differing = days.filter((day) => loaded.value.gameForDay(day) !== gameForDay(day).definition.id);
    expect(differing).toEqual([]);
    const first = calendar[0]?.day ?? 0;
    expect(() => loaded.value.gameForDay(first - 1)).toThrow(`calendar: day ${first - 1} has no entry`);
  });

  test("gives the verifier, for each day, the very engine the site plays that day", () => {
    const loaded = gamesFromModule(gamesModule);
    if (!loaded.ok) throw new Error(loaded.error);
    const last = calendar.at(-1)?.day ?? 0;
    const days = [calendar[0]?.day ?? 0, last, last + 1, last + 36_525];
    const differing = days.filter((day) => loaded.value.forDay(day).registry.get(gameForDay(day).definition.id) !== hostedGameForDay(day).definition);
    expect(differing).toEqual([]);
  });

  test("gives the site, for each day, the registry the verifier ranks that day with", () => {
    const loaded = gamesFromModule(gamesModule);
    if (!loaded.ok) throw new Error(loaded.error);
    const last = calendar.at(-1)?.day ?? 0;
    for (const day of [calendar[0]?.day ?? 0, last, last + 1, last + 36_525]) {
      const site = registryForDay(day);
      expect([...site.keys()]).toEqual([...registry.keys()]);
      expect(site.get(gameForDay(day).definition.id)).toBe(definitionForDay(day));
      expect([...site].filter(([id, def]) => def !== loaded.value.forDay(day).registry.get(id))).toEqual([]);
    }
    expect(() => registryForDay((calendar[0]?.day ?? 0) - 1)).toThrow(RangeError);
  });
});
