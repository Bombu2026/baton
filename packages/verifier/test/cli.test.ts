import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APP_SALT_DEV, serializeReplay, sha256, toHex, utf8, type Replay } from "@baton/engine";
import { executeCli, HEIGHTS_FILE, parseCliArgs, USAGE } from "../src/cli-core";
import { gamesFromModule, loadGames, registryFromModule } from "../src/registry-loader";
import { importGames, main } from "../src/cli";
import { toyGame } from "../../engine/src/testing/toy-game";
import { toyModule } from "../../engine/src/testing/toy-module";
import { DAY, honestReplay, registry, testPlayer, toyCalendar } from "./fixtures";

const root = mkdtempSync(join(tmpdir(), "baton-cli-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const games = { registry, gameForDay: toyCalendar };
const honest = honestReplay(testPlayer(20), 70);
const runner = honestReplay(testPlayer(21), 40);
const idOf = (text: string): string => toHex(sha256(utf8(text)));
const canonical = (replay: Replay): string => serializeReplay(replay);
const write = (path: string, value: unknown): string => {
  writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
  return path;
};
const run = (args: readonly string[]) => {
  const parsed = parseCliArgs(args);
  if (!parsed.ok) throw new Error(parsed.error);
  return executeCli(parsed.value, games);
};
const report = (args: readonly string[]) => JSON.parse(run(args).stdout);

describe("parseCliArgs", () => {
  test("reads a path and optional flags", () => {
    const parsed = parseCliArgs(["games/", "--day", "5", "--limit", "3", "--max-replays", "50", "--salt", "ab".repeat(32)]);
    expect(parsed.ok && parsed.value).toEqual({
      path: "games/",
      day: 5,
      limit: 3,
      maxReplays: 50,
      salt: new Uint8Array(32).fill(0xab),
    });
    const bare = parseCliArgs(["a.json"]);
    expect(bare.ok && bare.value).toEqual({ path: "a.json", day: null, limit: 1, maxReplays: null, salt: APP_SALT_DEV });
  });

  test("has no option to pick the game: the calendar decides", () => {
    const parsed = parseCliArgs(["a.json", "--game", "toy-taps"]);
    expect(parsed.ok).toBe(false);
    expect(!parsed.ok && parsed.error).toBe("unknown option --game");
    expect(USAGE).not.toContain("--game");
  });

  test("refuses malformed command lines", () => {
    for (const args of [[], ["a", "b"], ["a", "--bogus"], ["a", "--day"], ["a", "--day", "x"], ["a", "--day", "-1"], ["a", "--limit", "0"], ["a", "--max-replays", "0"], ["a", "--salt", "abc"], ["a", "--salt", "ab"]]) {
      expect(parseCliArgs(args).ok).toBe(false);
    }
  });
});

describe("executeCli on one file", () => {
  const good = write(join(root, "good.json"), canonical(honest));

  test("accepts a run as deposited, ids it by the SHA-256 of its bytes and says it is the day's game", () => {
    const out = run([good]);
    expect(out.code).toBe(0);
    expect(JSON.parse(out.stdout)).toEqual({
      ok: true,
      id: idOf(canonical(honest)),
      game: "toy-taps",
      day: DAY,
      calendar: "scheduled",
      player: honest.player,
      score: honest.score,
      stateHash: honest.stateHash,
    });
    expect(run([good]).stdout).toBe(out.stdout);
    expect(out.stdout.endsWith("\n")).toBe(true);
  });

  test("says when a valid run is not the game the calendar schedules for its day", () => {
    const out = executeCli(unwrapArgs([good]), { registry, gameForDay: () => "another-game" });
    expect(out.code).toBe(0);
    expect(JSON.parse(out.stdout)).toMatchObject({ ok: true, calendar: "off-calendar" });
  });

  test("refuses an envelope: id and height never come from the file", () => {
    const wrapped = write(join(root, "wrapped.json"), { id: "tx1", height: 7, replay: canonical(honest) });
    expect(report([wrapped])).toEqual({ ok: false, id: idOf(JSON.stringify({ id: "tx1", height: 7, replay: canonical(honest) })), reason: "parse-unknown-field", detail: "id" });
  });

  test("refuses text that is not the canonical form", () => {
    const pretty = write(join(root, "pretty.json"), JSON.stringify(honest, null, 2));
    expect(report([pretty])).toMatchObject({ ok: false, reason: "parse-non-canonical" });
  });

  test("exits 1 on a forged score, a parse error or the wrong day", () => {
    const forged = run([write(join(root, "forged.json"), { ...honest, score: honest.score + 1 })]);
    expect(forged.code).toBe(1);
    expect(JSON.parse(forged.stdout)).toMatchObject({ ok: false, reason: "score-mismatch", detail: String(honest.score) });
    expect(report([write(join(root, "broken.json"), "{oops")])).toMatchObject({ ok: false, reason: "parse-invalid-json", detail: "" });
    const wrongDay = run([good, "--day", String(DAY + 1)]);
    expect(wrongDay.code).toBe(1);
    expect(JSON.parse(wrongDay.stdout).reason).toBe("wrong-day");
  });

  test("exits 2 when the path does not exist", () => {
    const out = run([join(root, "missing.json")]);
    expect(out.code).toBe(2);
    expect(out.stderr).toContain("missing.json");
  });
});

function unwrapArgs(args: readonly string[]) {
  const parsed = parseCliArgs(args);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}

function dayDir(name: string, files: Readonly<Record<string, string>>, heights: Readonly<Record<string, unknown>> | null): string {
  const dir = join(root, name);
  mkdirSync(dir);
  for (const [file, text] of Object.entries(files)) write(join(dir, file), text);
  if (heights !== null) write(join(dir, HEIGHTS_FILE), heights);
  return dir;
}

describe("executeCli on a directory", () => {
  const files = {
    "a-honest.json": canonical(honest),
    "b-runner.json": canonical(runner),
    "c-forged.json": canonical({ ...runner, score: runner.score + 5 }),
    "d-huge.json": "x".repeat(2 * 1024 * 1024),
    "e-late.json": canonical(honest),
    "f-unlisted.json": canonical(runner),
  };
  const heights = { "a-honest.json": 12, "b-runner.json": 3, "c-forged.json": 4, "d-huge.json": 5, "e-late.json": 40, "g-gone.json": 6 };
  const dir = dayDir("day", { ...files, "notes.txt": "ignored" }, heights);

  test("ranks the day with heights from heights.json and ids from the content", () => {
    const out = run([dir, "--limit", "10"]);
    expect(out.code).toBe(0);
    const day = JSON.parse(out.stdout);
    expect(day).toMatchObject({ day: DAY, game: "toy-taps", complete: true, skipped: [], unchecked: [] });
    expect(day.winner).toMatchObject({ id: idOf(files["a-honest.json"]), height: 12 });
    expect(day.ranking.map((r: { id: string }) => r.id)).toEqual([idOf(files["a-honest.json"]), idOf(files["b-runner.json"])]);
    expect(day.rejected).toEqual([{ id: idOf(files["c-forged.json"]), reason: "score-mismatch" }]);
    expect(day.ignored).toEqual([
      { file: "d-huge.json", reason: "file-too-large" },
      { file: "f-unlisted.json", reason: "no-height" },
      { file: "g-gone.json", reason: "missing-file" },
    ]);
    expect(day.files["e-late.json"]).toBe(idOf(files["a-honest.json"]));
    expect(run([dir, "--limit", "10"]).stdout).toBe(out.stdout);
  });

  test("a later deposit of the winner's exact bytes neither voids it nor moves it", () => {
    const day = report([dir]);
    expect(day.winner.height).toBe(12);
    expect(day.rejected.map((r: { reason: string }) => r.reason)).not.toContain("duplicate-id");
  });

  test("an envelope deposited by a player cannot choose its height or take another id", () => {
    const thief = honestReplay(testPlayer(23), 70);
    const envelope = JSON.stringify({ id: idOf(canonical(honest)), height: 0, replay: canonical(thief) });
    const attacked = dayDir("attacked", { "honest.json": canonical(honest), "attacker.json": envelope }, { "honest.json": 10, "attacker.json": 9 });
    const day = report([attacked]);
    expect(day.winner.id).toBe(idOf(canonical(honest)));
    expect(day.rejected).toEqual([{ id: idOf(envelope), reason: "parse-unknown-field" }]);
  });

  test("stops at --max-replays and declares no winner it cannot prove", () => {
    const forged = Object.fromEntries(
      Array.from({ length: 4 }, (_, i) => [`f${i}.json`, canonical({ ...honestReplay(testPlayer(30 + i), 30), score: honest.score + 1 + i })]),
    );
    const spammed = dayDir("spammed", { ...forged, "honest.json": canonical(honest) }, Object.fromEntries(Object.keys({ ...forged, "honest.json": "" }).map((f) => [f, 1])));
    const out = run([spammed, "--max-replays", "2"]);
    expect(out.code).toBe(1);
    expect(JSON.parse(out.stdout)).toMatchObject({ winner: null, complete: false, replays: 2 });
    expect(JSON.parse(out.stdout).skipped).toHaveLength(3);
  });

  test("exits 2 without a valid heights.json", () => {
    const bare = dayDir("bare", { "a.json": canonical(honest) }, null);
    expect(run([bare, "--day", String(DAY)]).code).toBe(2);
    expect(run([bare, "--day", String(DAY)]).stderr).toContain(HEIGHTS_FILE);
    for (const [name, heights] of [["neg", { "a.json": -1 }], ["frac", { "a.json": 1.5 }], ["text", { "a.json": "1" }], ["slash", { "../a.json": 1 }], ["list", [1]], ["broken", "{"]] as const) {
      const dir = dayDir(`bad-${name}`, { "a.json": canonical(honest) }, heights as unknown as Record<string, unknown>);
      expect(run([dir, "--day", String(DAY)]).code).toBe(2);
    }
  });

  test("needs --day when the files span several days", () => {
    const other = canonical(honestReplay(testPlayer(22), 50, 10, DAY + 1));
    const mixed = dayDir("mixed", { "a.json": canonical(honest), "b.json": other }, { "a.json": 1, "b.json": 2 });
    expect(run([mixed]).code).toBe(2);
    expect(run([mixed, "--day", String(DAY)]).code).toBe(0);
  });

  test("exits 1 when no run is valid and 2 when no day can be inferred", () => {
    const empty = dayDir("empty", {}, {});
    expect(run([empty]).code).toBe(2);
    const out = run([empty, "--day", String(DAY)]);
    expect(out.code).toBe(1);
    expect(JSON.parse(out.stdout).winner).toBeNull();
  });
});

describe("games loading and main", () => {
  test("explains clearly when @baton/games is missing", async () => {
    const loaded = await loadGames(() => Promise.reject(new Error("Cannot find module")));
    expect(loaded.ok).toBe(false);
    expect(!loaded.ok && loaded.error).toContain("@baton/games");
    const out = await main([join(root, "good.json")], () => Promise.reject(new Error("nope")));
    expect(out.code).toBe(2);
    expect(out.stderr).toContain("@baton/games");
  });

  test("accepts a registry map, game modules or bare definitions", () => {
    for (const mod of [{ registry }, { games: [toyModule] }, { games: [toyGame] }, { default: { games: [toyModule] } }]) {
      const result = registryFromModule(mod);
      expect(result.ok && result.value.get("toy-taps")?.id).toBe("toy-taps");
    }
  });

  test("refuses modules without usable games", () => {
    for (const mod of [null, {}, { games: [{}] }, { games: "x" }, { registry: new Map([["x", {}]]) }, { games: [toyGame, toyGame] }]) {
      expect(registryFromModule(mod).ok).toBe(false);
    }
  });

  test("takes the calendar from the games module, as ids", () => {
    for (const gameForDay of [() => toyModule, () => toyGame, () => "toy-taps"]) {
      for (const mod of [{ games: [toyModule], gameForDay }, { default: { games: [toyModule], gameForDay } }]) {
        const loaded = gamesFromModule(mod);
        expect(loaded.ok && loaded.value.gameForDay(DAY)).toBe("toy-taps");
      }
    }
  });

  test("refuses a games module without a calendar, and a calendar that names no game", () => {
    const loaded = gamesFromModule({ games: [toyModule] });
    expect(loaded.ok).toBe(false);
    expect(!loaded.ok && loaded.error).toContain("gameForDay");
    const odd = gamesFromModule({ games: [toyModule], gameForDay: () => 42 });
    expect(odd.ok).toBe(true);
    if (odd.ok) expect(() => odd.value.gameForDay(DAY)).toThrow("gameForDay returned neither a game nor a game id");
  });

  test("the default importer resolves tsconfig aliases at runtime", async () => {
    const engine = await importGames("@baton/engine");
    expect(typeof (engine as { verifyReplay?: unknown }).verifyReplay).toBe("function");
  });

  test("the real entry point prints usage and exits 2 without arguments", () => {
    const cli = join(import.meta.dir, "../src/cli.ts");
    const child = Bun.spawnSync([process.execPath, cli], { stdout: "pipe", stderr: "pipe" });
    expect(child.exitCode).toBe(2);
    expect(child.stdout.toString()).toBe("");
    expect(child.stderr.toString()).toContain(USAGE);
  });

  test("main prints usage without loading games, then runs with games and their calendar", async () => {
    let imports = 0;
    const usage = await main([], () => {
      imports++;
      return Promise.resolve({ registry, gameForDay: toyCalendar });
    });
    expect(usage.code).toBe(2);
    expect(usage.stderr).toContain(USAGE);
    expect(imports).toBe(0);
    const ok = await main([join(root, "good.json")], () => Promise.resolve({ games: [toyModule], gameForDay: toyCalendar }));
    expect(ok.code).toBe(0);
    const noCalendar = await main([join(root, "good.json")], () => Promise.resolve({ games: [toyModule] }));
    expect(noCalendar.code).toBe(2);
  });
});
