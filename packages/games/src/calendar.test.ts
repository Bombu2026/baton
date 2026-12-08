import { describe, expect, test } from "bun:test";
import { engineId, sha256, toHex, utf8, type GameModule } from "@baton/engine";
import { daysOf, scheduleOf, type CalendarCycle, type CalendarEntry, type KeptEngine } from "./calendar";
import helicopterMoney, { helicopterMoneyHosted } from "./helicopter-money";
import { calendar, cycles, definitionForDay, engines, gameForDay, games, getHostedGame, hostedGameForDay } from "./index";

// Paid on devnet as Helicopter Money (docs/runbook.md §2.13): the calendar starts there.
const FIRST_DAY = 20_794;
const HORIZON_DAYS = 400;
const CENTURY_DAYS = 36_525;

// The days inscribed so far, as first published. Appending days keeps this digest. Changing one of
// these days breaks it: never re-pin a day that has started or that starts within three days.
const INSCRIBED = { through: 21_214, sha256: "d70d8dde3740ab60202c89004aba7673eefd861c11c0257ae597c207e5ef5256" } as const;

// The cycles inscribed so far. A new cycle goes at the end and starts at least three days after its
// commit: it re-pins every day from its start on, so it must never reach a day already open.
const INSCRIBED_CYCLES = { count: 1, sha256: "2d93bb1dfa9f8dc5ef56bf1c150b7747843c8453cca4329bf33440c3310fea49" } as const;

const lineOf = (entry: CalendarEntry): string => `${entry.day} ${entry.game} ${entry.engine}`;
const cycleLine = (cycle: CalendarCycle): string => `${cycle.from} ${cycle.slots.map((slot) => `${slot.game} ${slot.engine}`).join(" ")}`;
const lastDay = calendar.at(-1)?.day ?? FIRST_DAY;
// Three full loops of every cycle, from its first day: enough to meet each slot and each wrap.
const cycleDays: readonly number[] = cycles.flatMap((cycle) => Array.from({ length: 3 * cycle.slots.length + 1 }, (_, index) => cycle.from + index));
const everyDay: readonly number[] = [...calendar.map((entry) => entry.day), ...cycleDays];

const pinnedEngines = (modules: readonly GameModule<unknown>[]): readonly string[] => {
  const schedule = scheduleOf(calendar, modules, cycles);
  return everyDay.map((day) => engineId(schedule(day).definition));
};
const withDefinition = (patch: Partial<GameModule<unknown>["definition"]>): GameModule<unknown> => ({
  ...helicopterMoney,
  definition: { ...helicopterMoney.definition, ...patch },
});
const kept: readonly KeptEngine[] = games.map((module) => ({ module, hosted: getHostedGame(module.definition.id)! }));
const slot = (module: GameModule<unknown>) => ({ game: module.definition.id, engine: engineId(module.definition) });

describe("the frozen calendar", () => {
  test("covers at least 400 consecutive days from day 20794, one entry per day", () => {
    expect(calendar[0]?.day).toBe(FIRST_DAY);
    expect(calendar.length).toBeGreaterThanOrEqual(HORIZON_DAYS);
    expect(calendar.every((entry, index) => entry.day === FIRST_DAY + index)).toBe(true);
  });

  test("pins each day to a kept engine of that very game", () => {
    const keptIds = new Map(engines.map((module) => [engineId(module.definition), module.definition.id]));
    const slots = [...calendar, ...cycles.flatMap((cycle) => cycle.slots)];
    expect(slots.filter((entry) => keptIds.get(entry.engine) !== entry.game)).toEqual([]);
  });

  test("keeps every current game among the engines, each engine once", () => {
    for (const game of games) expect(engines).toContain(game);
    const ids = engines.map((module) => engineId(module.definition));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("never changes a day already inscribed", () => {
    const inscribed = calendar.filter((entry) => entry.day <= INSCRIBED.through);
    expect(inscribed.at(-1)?.day).toBe(INSCRIBED.through);
    expect(toHex(sha256(utf8(inscribed.map(lineOf).join("\n"))))).toBe(INSCRIBED.sha256);
  });

  test("keeps day 20794 on Helicopter Money, the game paid that day on devnet", () => {
    expect(gameForDay(FIRST_DAY)).toBe(helicopterMoney);
  });

  test("serves each day the engine the calendar pins", () => {
    const served = calendar.filter((entry) => engineId(gameForDay(entry.day).definition) !== entry.engine);
    expect(served).toEqual([]);
  });

  test("refuses a day before the calendar with a clear message", () => {
    expect(() => gameForDay(FIRST_DAY - 1)).toThrow(`gameForDay: day ${FIRST_DAY - 1} is not on the calendar, which runs from day ${FIRST_DAY} on`);
    expect(() => gameForDay(FIRST_DAY - 1)).toThrow(RangeError);
  });
});

describe("the calendar never ends", () => {
  test("gives every day after the table a kept engine, a century on too", () => {
    const keptIds = new Set(engines.map((module) => engineId(module.definition)));
    for (const day of [lastDay + 1, lastDay + 2, lastDay + HORIZON_DAYS, lastDay + CENTURY_DAYS]) {
      expect(keptIds.has(engineId(gameForDay(day).definition))).toBe(true);
    }
  });

  test("goes on with the table's rotation: no game twice in a row, across the table's end and each loop", () => {
    const run = [lastDay - 1, lastDay, ...cycleDays].map((day) => gameForDay(day).definition.id);
    expect(run.filter((id, index) => id === run[index + 1])).toEqual([]);
    expect(gameForDay(lastDay + 1).definition.id).toBe("stack-ranking");
  });

  test("starts the first cycle the day after the table, each later cycle after the one before", () => {
    expect(cycles[0]?.from).toBe(lastDay + 1);
    expect(cycles.every((cycle, index) => index === 0 || cycle.from > cycles[index - 1]!.from)).toBe(true);
  });

  test("never changes a cycle already inscribed", () => {
    const inscribed = cycles.slice(0, INSCRIBED_CYCLES.count);
    expect(inscribed.length).toBe(INSCRIBED_CYCLES.count);
    expect(toHex(sha256(utf8(inscribed.map(cycleLine).join("\n"))))).toBe(INSCRIBED_CYCLES.sha256);
  });
});

describe("the site plays the engine each day pins", () => {
  test("serves the player, each day, the hosted twin of the engine the calendar pins", () => {
    const strays = everyDay.filter((day) => {
      const rules = gameForDay(day);
      const hosted = hostedGameForDay(day);
      return hosted.definition !== rules.definition || definitionForDay(day) !== rules.definition || hosted.createRenderer === rules.createRenderer;
    });
    expect(strays).toEqual([]);
  });

  test("after a new version of a game, a day pinned to the old one is still played on the old one", () => {
    const v2 = withDefinition({ version: 2 });
    const v2Hosted: GameModule<unknown> = { ...helicopterMoneyHosted, definition: v2.definition };
    const current = kept.filter((engine) => engine.module !== helicopterMoney);
    const days = daysOf(calendar, cycles, [{ module: v2, hosted: v2Hosted }, ...current, { module: helicopterMoney, hosted: helicopterMoneyHosted }]);
    expect(days.hostedGameForDay(FIRST_DAY)).toBe(helicopterMoneyHosted);
    expect(days.gameForDay(FIRST_DAY)).toBe(helicopterMoney);
  });

  test("refuses a hosted twin that plays other rules", () => {
    const other: KeptEngine = { module: helicopterMoney, hosted: { ...helicopterMoneyHosted, definition: { ...helicopterMoney.definition } } };
    expect(() => daysOf(calendar, cycles, [...kept.filter((engine) => engine.module !== helicopterMoney), other])).toThrow(
      "daysOf: the hosted helicopter-money@1 does not play the same rules",
    );
  });
});

describe("a schedule read from the calendar", () => {
  test("adding a game changes no day", () => {
    const fifth = withDefinition({ id: "payroll-admin" });
    expect(pinnedEngines([...engines, fifth])).toEqual(pinnedEngines(engines));
  });

  test("a new version of a game changes no day while the old one is kept", () => {
    const current = engines.filter((module) => module !== helicopterMoney);
    const bumped = [withDefinition({ version: 2 }), ...current, helicopterMoney];
    expect(pinnedEngines(bumped)).toEqual(pinnedEngines(engines));
    expect(scheduleOf(calendar, bumped, cycles)(FIRST_DAY)).toBe(helicopterMoney);
  });

  test("a day whose engine is no longer kept is refused, never played on another version", () => {
    const current = engines.filter((module) => module !== helicopterMoney);
    const schedule = scheduleOf(calendar, [withDefinition({ version: 2 }), ...current], cycles);
    expect(() => schedule(FIRST_DAY)).toThrow(`gameForDay: day ${FIRST_DAY} pins helicopter-money@1, which no kept engine provides`);
    expect(schedule(FIRST_DAY + 1).definition.id).toBe("stack-ranking");
  });

  test("refuses two rule sets that claim the same engine", () => {
    expect(() => scheduleOf(calendar, [...engines, withDefinition({})])).toThrow("scheduleOf: engine helicopter-money@1 is listed twice");
  });

  test("without a cycle, a day after the table is refused with a clear message", () => {
    expect(() => scheduleOf(calendar, engines)(lastDay + 1)).toThrow(
      `gameForDay: day ${lastDay + 1} is not on the calendar, which runs from day ${FIRST_DAY} to day ${lastDay}`,
    );
  });

  test("a later cycle takes over on its first day, never before", () => {
    const later: CalendarCycle = { from: lastDay + 10, slots: [slot(helicopterMoney)] };
    const schedule = scheduleOf(calendar, engines, [...cycles, later]);
    expect(schedule(lastDay + 9)).toBe(gameForDay(lastDay + 9));
    expect(schedule(lastDay + 10)).toBe(helicopterMoney);
    expect(schedule(lastDay + 11)).toBe(helicopterMoney);
  });

  test("refuses a cycle on the table, out of order, or with no slot", () => {
    const one = [slot(helicopterMoney)];
    const broken: readonly (readonly CalendarCycle[])[] = [
      [{ from: lastDay, slots: one }],
      [{ from: lastDay + 5, slots: one }, { from: lastDay + 5, slots: one }],
      [{ from: lastDay + 1, slots: [] }],
      [{ from: lastDay + 1.5, slots: one }],
    ];
    for (const list of broken) expect(() => scheduleOf(calendar, engines, list)).toThrow(/^scheduleOf: /);
  });
});
