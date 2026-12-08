import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APP_SALT_DEV, engineId, serializeReplay, type GameDefinition } from "@baton/engine";
import { toyGame } from "../../engine/src/testing/toy-game";
import { HEIGHTS_FILE, parseCliArgs, runCli } from "../src/cli-core";
import { rankDay } from "../src/rank";
import { gamesFromModule, type LoadedGames } from "../src/registry-loader";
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
function load(games: readonly Def[]): LoadedGames {
  const loaded = gamesFromModule(moduleOf(games));
  if (!loaded.ok) throw new Error(loaded.error);
  return loaded.value;
}
const entry = (id: string, height: number, replay: unknown): StoredReplay => ({ id, height, replay });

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
  });

  test("refuses a malformed calendar", () => {
    const malformed: readonly unknown[] = ["x", [{ day: DAY, game: toy.id }], [{ day: -1, game: toy.id, engine: engineId(toy) }], [...calendar, calendar[0]]];
    for (const table of malformed) expect({ table, ok: gamesFromModule(moduleOf([toy, tap], table)).ok }).toEqual({ table, ok: false });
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
