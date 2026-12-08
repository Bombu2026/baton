import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serializeLink, serializeReplay, sha256, toHex, utf8, type Replay } from "@baton/engine";
import { HEIGHTS_FILE, parseCliArgs, runCli, USAGE } from "../src/cli-core";
import { main } from "../src/cli";
import { DAY, honestReplay, registry, testPlayer, toyCalendar } from "./fixtures";
import { linkOf, newGuest, type TestGuest } from "./link-fixtures";

const root = mkdtempSync(join(tmpdir(), "baton-cli-links-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const games = { registry, gameForDay: toyCalendar };
const WALLET = testPlayer(800);
const idOf = (text: string): string => toHex(sha256(utf8(text)));

function dir(name: string, files: Readonly<Record<string, string>>, heights: Readonly<Record<string, number>> | null): string {
  const path = join(root, name);
  mkdirSync(path);
  for (const [file, text] of Object.entries(files)) writeFileSync(join(path, file), text);
  if (heights !== null) writeFileSync(join(path, HEIGHTS_FILE), JSON.stringify(heights));
  return path;
}

async function cli(args: readonly string[]) {
  const parsed = parseCliArgs(args);
  if (!parsed.ok) throw new Error(parsed.error);
  const out = await runCli(parsed.value, games);
  return { ...out, report: out.stdout === "" ? null : JSON.parse(out.stdout) };
}

interface Played {
  readonly guest: TestGuest;
  readonly replay: Replay;
}

async function twoPlayers(): Promise<readonly [Played, Played]> {
  const a = await newGuest();
  const b = await newGuest();
  const ra = honestReplay(a.key, 90, 1);
  const rb = honestReplay(b.key, 30);
  if (ra.score === rb.score) return twoPlayers();
  return ra.score > rb.score ? [{ guest: a, replay: ra }, { guest: b, replay: rb }] : [{ guest: b, replay: rb }, { guest: a, replay: ra }];
}

describe("parseCliArgs --links", () => {
  test("reads the links directory, and leaves it out when absent", () => {
    const parsed = parseCliArgs(["runs/", "--links", "links/"]);
    expect(parsed.ok && parsed.value.links).toBe("links/");
    const bare = parseCliArgs(["runs/"]);
    expect(bare.ok && "links" in bare.value).toBe(false);
    expect(USAGE).toContain("--links");
  });
});

describe("runCli with a runs directory and a links directory", () => {
  test("prints the payable winner with its wallet, even when the run was linked after it was played", async () => {
    const [best] = await twoPlayers();
    const runText = serializeReplay(best.replay);
    const linkText = serializeLink(await linkOf(best.guest, WALLET));
    const runs = dir("paid-runs", { "run.json": runText }, { "run.json": 10 });
    const links = dir("paid-links", { "link.json": linkText }, { "link.json": 25 });

    const out = await cli([runs, "--links", links]);

    expect(out.code).toBe(0);
    expect(out.report.payable).toMatchObject({ id: idOf(runText), player: best.guest.key, wallet: WALLET, score: best.replay.score });
    expect(out.report.ranking[0]).toMatchObject({ id: idOf(runText), wallet: WALLET });
    expect(out.report.links).toMatchObject({ accepted: [{ id: idOf(linkText), height: 25, guest: best.guest.key, wallet: WALLET }], rejected: [], ignored: [], unread: [] });
    expect(out.report.links.files).toEqual({ "link.json": idOf(linkText) });
  });

  test("skips an unlinked best run as a guest and pays the next linked one", async () => {
    const [best, runner] = await twoPlayers();
    const runs = dir("guest-runs", { "a.json": serializeReplay(best.replay), "b.json": serializeReplay(runner.replay) }, { "a.json": 1, "b.json": 2 });
    const links = dir("guest-links", { "l.json": serializeLink(await linkOf(runner.guest, WALLET)) }, { "l.json": 3 });

    const out = await cli([runs, "--links", links]);

    expect(out.code).toBe(0);
    expect(out.report.winner).toMatchObject({ player: best.guest.key, wallet: null });
    expect(out.report.payable).toMatchObject({ player: runner.guest.key, wallet: WALLET });
  });

  test("exits 1 when no valid run is linked, and reports the forged link", async () => {
    const [best] = await twoPlayers();
    const thief = await newGuest();
    const forged = serializeLink({ ...(await linkOf(thief, WALLET)), guest: best.guest.key });
    const runs = dir("unpaid-runs", { "a.json": serializeReplay(best.replay) }, { "a.json": 1 });
    const links = dir("unpaid-links", { "forged.json": forged }, { "forged.json": 1 });

    const out = await cli([runs, "--links", links]);

    expect(out.code).toBe(1);
    expect(out.report.payable).toBeNull();
    expect(out.report.winner).toMatchObject({ player: best.guest.key, wallet: null });
    expect(out.report.links.rejected).toEqual([{ id: idOf(forged), reason: "bad-signature" }]);
  });

  test("exits 2 without heights for the links, or with a single run file", async () => {
    const [best] = await twoPlayers();
    const runs = dir("usage-runs", { "a.json": serializeReplay(best.replay) }, { "a.json": 1 });
    const bare = dir("usage-links", {}, null);

    const noHeights = await cli([runs, "--links", bare]);
    const file = await cli([join(runs, "a.json"), "--links", runs]);
    const missing = await cli([runs, "--links", join(root, "nowhere")]);

    expect(noHeights.code).toBe(2);
    expect(noHeights.stderr).toContain(HEIGHTS_FILE);
    expect(file.code).toBe(2);
    expect(file.stderr).toContain("--links");
    expect(missing.code).toBe(2);
  });

  test("main runs it with the games module", async () => {
    const [best] = await twoPlayers();
    const runs = dir("main-runs", { "a.json": serializeReplay(best.replay) }, { "a.json": 1 });
    const links = dir("main-links", { "l.json": serializeLink(await linkOf(best.guest, WALLET)) }, { "l.json": 1 });

    const out = await main([runs, "--links", links], () => Promise.resolve({ registry, gameForDay: toyCalendar }));

    expect(out.code).toBe(0);
    expect(JSON.parse(out.stdout).payable.wallet).toBe(WALLET);
  });

  test("without --links the runs directory still ranks, and nothing is payable", async () => {
    const [best] = await twoPlayers();
    const runs = dir("legacy-runs", { "a.json": serializeReplay(best.replay) }, { "a.json": 1 });

    const out = await cli([runs, "--day", String(DAY)]);

    expect(out.code).toBe(0);
    expect(out.report.winner.player).toBe(best.guest.key);
    expect(out.report.payable).toBeNull();
  });
});
