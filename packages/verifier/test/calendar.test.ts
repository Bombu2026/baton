import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APP_SALT_DEV, engineId, serializeReplay, type GameDefinition } from "@baton/engine";
import { toyGame } from "../../engine/src/testing/toy-game";
import { HEIGHTS_FILE, parseCliArgs, runCli } from "../src/cli-core";
import { rankDay } from "../src/rank";
import { gamesFromModule, type LoadedGames, type PinnedGames } from "../src/registry-loader";
import type { StoredReplay } from "../src/store";
import { DAY, honestReplay, tapGame, tapReplay, testPlayer } from "./fixtures";

type Def = GameDefinition<unknown>;
const toy = toyGame as Def;
const tap = tapGame as Def;
const extra: Def = { ...tap, id: "extra-game" };
const rotation = (games: readonly Def[]) => (day: number): Def => games[day % games.length]!;
// The frozen calendar: each day's game and the exact engine it is played with.
const calendar = Object.freeze([
  { day: DAY, game: toy.id, engine: engineId(toy) },
  { day: DAY + 1, game: tap.id, engine: engineId(tap) },
]);
const moduleOf = (games: readonly Def[], table: unknown = calendar) => ({ games, gameForDay: rotation(games), calendar: table });
function load(games: readonly Def[], engines?: readonly Def[]): PinnedGames {
  const loaded = gamesFromModule(engines === undefined ? moduleOf(games) : { ...moduleOf(games), engines });
  if (!loaded.ok) throw new Error(loaded.error);
  return loaded.value;
}
const entry = (id: string, height: number, replay: unknown): StoredReplay => ({ id, height, replay });
const rankWith = (games: LoadedGames, entries: readonly StoredReplay[]) =>
  rankDay(entries, games.registry, { day: DAY, appSalt: APP_SALT_DEV, gameForDay: games.gameForDay });

const root = mkdtempSync(join(tmpdir(), "baton-calendar-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("a frozen calendar decides the game of a day", () => {
  const honest = honestReplay(testPlayer(8000), 60);
  const other = tapReplay(testPlayer(8001), 10);

  test("adding a game shifts the rotation, but not a day already in the calendar", () => {
    expect(rotation([toy, tap, extra])(DAY).id).not.toBe(toy.id);
    const five = load([toy, tap, extra]);
    const result = rankDay([entry("honest", 2, honest), entry("other", 1, other)], five.registry, { day: DAY, appSalt: APP_SALT_DEV, gameForDay: five.gameForDay });
    expect(result.game).toBe(toy.id);
    expect(result.winner?.id).toBe("honest");
    expect(five.gameForDay(DAY + 1)).toBe(load([toy, tap]).gameForDay(DAY + 1));
  });

  test("a new version of the day's game refuses the day instead of rejecting its runs", () => {
    const bumped = load([{ ...toy, version: toy.version + 1 }, tap]);
    expect(() => bumped.gameForDay(DAY)).toThrow(`calendar: day ${DAY} pins ${engineId(toy)}`);
  });

  test("a day missing from the calendar is not ranked", () => {
    expect(() => load([toy, tap]).gameForDay(DAY + 2)).toThrow(`calendar: day ${DAY + 2} has no entry`);
    expect(() => load([toy, tap]).forDay(DAY + 2)).toThrow(`calendar: day ${DAY + 2} has no entry`);
  });

  test("refuses a malformed calendar", () => {
    const malformed: readonly unknown[] = ["x", [{ day: DAY, game: toy.id }], [{ day: -1, game: toy.id, engine: engineId(toy) }], [...calendar, calendar[0]]];
    for (const table of malformed) expect({ table, ok: gamesFromModule(moduleOf([toy, tap], table)).ok }).toEqual({ table, ok: false });
  });

  test("never falls back on a gameForDay rotation: a module without a calendar is refused", () => {
    for (const mod of [{ games: [toy, tap], gameForDay: rotation([toy, tap]) }, { default: { games: [toy, tap], gameForDay: rotation([toy, tap]) } }]) {
      const loaded = gamesFromModule(mod);
      expect(loaded.ok).toBe(false);
      expect(!loaded.ok && loaded.error).toBe('@baton/games exports no frozen "calendar": the day\'s game never comes from a rotation');
    }
  });

  test("reads the calendar on the default export too", () => {
    const loaded = gamesFromModule({ default: { games: [toy, tap], calendar } });
    expect(loaded.ok && loaded.value.gameForDay(DAY + 1)).toBe(tap.id);
  });

  test("the command line exits 2 on a day it may not rank, in directory mode too", async () => {
    writeFileSync(join(root, "run.json"), serializeReplay(honest));
    writeFileSync(join(root, HEIGHTS_FILE), JSON.stringify({ "run.json": 1 }));
    const parsed = parseCliArgs([root, "--day", String(DAY + 2)]);
    if (!parsed.ok) throw new Error(parsed.error);
    const out = await runCli(parsed.value, load([toy, tap]));
    expect(out).toEqual({ code: 2, stdout: "", stderr: `calendar: day ${DAY + 2} has no entry, so it is not ranked\n` });
  });
});

describe("cycles carry the calendar on without end", () => {
  const slot = (def: Def) => ({ game: def.id, engine: engineId(def) });
  const cycles = Object.freeze([{ from: DAY + 2, slots: [slot(tap), slot(toy)] }]);
  const withCycles = (list: unknown, games: readonly Def[] = [toy, tap]) => gamesFromModule({ ...moduleOf(games), cycles: list });

  test("a day after the table follows the cycle, a million days on too", () => {
    const loaded = withCycles(cycles);
    if (!loaded.ok) throw new Error(loaded.error);
    expect([DAY + 2, DAY + 3, DAY + 4, DAY + 2 + 1_000_000].map(loaded.value.gameForDay)).toEqual([tap.id, toy.id, tap.id, tap.id]);
    expect(loaded.value.forDay(DAY + 3).gameForDay(DAY + 3)).toBe(toy.id);
    expect(() => loaded.value.gameForDay(DAY - 1)).toThrow(`calendar: day ${DAY - 1} has no entry`);
  });

  test("a later cycle takes over on its first day, never before", () => {
    const loaded = withCycles([...cycles, { from: DAY + 10, slots: [slot(toy)] }]);
    if (!loaded.ok) throw new Error(loaded.error);
    expect([DAY + 8, DAY + 9, DAY + 10, DAY + 11].map(loaded.value.gameForDay)).toEqual([tap.id, toy.id, toy.id, toy.id]);
  });

  test("reads the cycles on the default export too", () => {
    const loaded = gamesFromModule({ default: { games: [toy, tap], calendar, cycles } });
    expect(loaded.ok && loaded.value.gameForDay(DAY + 3)).toBe(toy.id);
  });

  test("a cycle day whose engine is retired is ranked with that engine", () => {
    const toy2: Def = { ...toy, version: toy.version + 1 };
    const loaded = gamesFromModule({ ...moduleOf([toy2, tap]), cycles, engines: [toy] });
    if (!loaded.ok) throw new Error(loaded.error);
    expect(() => loaded.value.gameForDay(DAY + 3)).toThrow(`calendar: day ${DAY + 3} pins ${engineId(toy)}, the games module holds ${engineId(toy2)}`);
    expect(loaded.value.forDay(DAY + 3).registry.get(toy.id)).toBe(toy);
  });

  test("refuses malformed cycles", () => {
    const one = [slot(toy)];
    const malformed: readonly unknown[] = [
      "x",
      [{ from: DAY + 1, slots: one }],
      [{ from: DAY + 5, slots: one }, { from: DAY + 5, slots: one }],
      [{ from: DAY + 2, slots: [] }],
      [{ from: DAY + 2.5, slots: one }],
      [{ from: DAY + 2, slots: [{ game: toy.id }] }],
      [{ slots: one }],
    ];
    for (const list of malformed) expect({ list, ok: withCycles(list).ok }).toEqual({ list, ok: false });
  });
});

describe("a retired engine the calendar still pins stays replayable", () => {
  const toy2: Def = { ...toy, version: toy.version + 1 };
  const honest = honestReplay(testPlayer(8100), 60);
  // The same taps filed under the current version: they must not win a day pinned to the old one.
  const current = { ...honest, engine: engineId(toy2) };

  test("the day's games hold the engine the calendar pins, and rank the day with it", () => {
    const loaded = load([toy2, tap], [toy2, toy, tap]);
    expect(() => loaded.gameForDay(DAY)).toThrow(`calendar: day ${DAY} pins ${engineId(toy)}, the games module holds ${engineId(toy2)}`);
    const day = loaded.forDay(DAY);
    expect(day.registry.get(toy.id)).toBe(toy);
    expect(day.registry.get(tap.id)).toBe(tap);
    expect(day.gameForDay(DAY)).toBe(toy.id);
    const result = rankWith(day, [entry("honest", 2, honest), entry("current", 1, current)]);
    expect(result.winner?.id).toBe("honest");
    expect(result.rejected).toEqual([{ id: "current", reason: "engine-mismatch" }]);
  });

  test("a day whose engine is current is ranked as before", () => {
    const loaded = load([toy2, tap], [toy2, toy, tap]);
    expect(loaded.forDay(DAY + 1).gameForDay(DAY + 1)).toBe(tap.id);
    expect(loaded.forDay(DAY + 1).registry.get(toy.id)).toBe(toy2);
  });

  // What verify.yml, pay.yml, watch.yml and archive.yml run: the command line, given the module's games.
  test("the command line ranks such a day with the engine the calendar pins, in directory and file mode", async () => {
    const dir = join(root, "retired");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "honest.json"), serializeReplay(honest));
    writeFileSync(join(dir, "current.json"), serializeReplay(current));
    writeFileSync(join(dir, HEIGHTS_FILE), JSON.stringify({ "honest.json": 2, "current.json": 1 }));
    const games = load([toy2, tap], [toy2, toy, tap]);
    const run = async (args: readonly string[]) => {
      const parsed = parseCliArgs(args);
      if (!parsed.ok) throw new Error(parsed.error);
      return runCli(parsed.value, games);
    };

    const ranked = await run([dir, "--day", String(DAY)]);
    const file = await run([join(dir, "honest.json")]);

    expect(ranked.stderr).toBe("");
    expect(ranked.code).toBe(0);
    expect(JSON.parse(ranked.stdout)).toMatchObject({ game: toy.id, winner: { player: honest.player }, rejected: [{ reason: "engine-mismatch" }] });
    expect(file.code).toBe(0);
    expect(JSON.parse(file.stdout)).toMatchObject({ ok: true, calendar: "scheduled" });
  });

  test("the command line still refuses a day whose engine is no longer kept", async () => {
    const parsed = parseCliArgs([join(root, "retired", "honest.json")]);
    if (!parsed.ok) throw new Error(parsed.error);
    const out = await runCli(parsed.value, load([toy2, tap]));
    expect(out).toEqual({ code: 2, stdout: "", stderr: `calendar: day ${DAY} pins ${engineId(toy)}, which the games module no longer keeps\n` });
  });

  test("a day whose engine is no longer kept is refused, not ranked on another version", () => {
    const loaded = load([toy2, tap]);
    expect(() => loaded.forDay(DAY)).toThrow(`calendar: day ${DAY} pins ${engineId(toy)}, which the games module no longer keeps`);
  });

  test("refuses engines that are not definitions, or two rule sets with the same engine", () => {
    const broken: readonly unknown[] = ["x", [{}], [toy2, { ...toy2 }]];
    for (const engines of broken) expect({ engines, ok: gamesFromModule({ ...moduleOf([toy2, tap]), engines }).ok }).toEqual({ engines, ok: false });
    expect(gamesFromModule({ ...moduleOf([toy, tap]), engines: [{ ...toy }] }).ok).toBe(false);
  });
});
