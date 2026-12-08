import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scheduledFiles, workflow, type Json, type Workflow } from "./workflow-yaml";

// archive.yml writes one file per settled day under results/ from a job with no checkout, and keeps
// the scheduled workflows alive (docs/architecture.md §7, finding WF-05). Each step script runs here
// under bash, with a fake `gh` that records its calls.
const REPO = "owner/baton";
const DAY = "20430";
const TARGET = `results/devnet/${DAY}.json`;
const FAKE_GH = [
  "#!/bin/bash",
  "set -eu",
  'printf "%s\\n" "$*" >> "$FAKE_GH/calls"',
  'path=""; prev=""',
  'for arg in "$@"; do',
  '  case "$arg" in repos/*) path="$arg" ;; esac',
  '  if [ "$prev" = --input ]; then cp "$arg" "$FAKE_GH/body.json"; fi',
  '  prev="$arg"',
  "done",
  "case \"$*\" in *\"--jq .state\"*) awk -v w=\"${path##*/}\" '$1 == w { print $2; found = 1 } END { exit !found }' \"$FAKE_GH/states\" ;; esac",
  "",
].join("\n");

const root = mkdtempSync(join(tmpdir(), "baton-archive-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

interface Box {
  readonly dir: string;
  readonly gh: string;
  readonly temp: string;
}
interface Outcome {
  readonly code: number;
  readonly log: string;
  readonly calls: readonly string[];
  readonly output: string;
}

function box(states: readonly string[] = []): Box {
  const dir = mkdtempSync(join(root, "run-"));
  const gh = join(dir, "gh-log");
  const temp = join(dir, "runner");
  for (const path of [join(dir, "bin"), gh, join(temp, "archive")]) mkdirSync(path, { recursive: true });
  writeFileSync(join(dir, "bin", "gh"), FAKE_GH, { mode: 0o755 });
  writeFileSync(join(gh, "states"), states.map((line) => `${line}\n`).join(""));
  writeFileSync(join(gh, "calls"), "");
  writeFileSync(join(dir, "github-output"), "");
  return { dir, gh, temp };
}

const report = (fields: Json = {}): string =>
  `${JSON.stringify({ day: Number(DAY), network: "devnet", complete: true, source: { complete: true }, digest: "ab12", ...fields }, null, 2)}\n`;

function archive(): Workflow {
  return workflow("archive.yml");
}

function script(job: string, step: string): string {
  const run = archive().jobs?.[job]?.steps?.find((s) => s.id === step)?.run;
  if (run === undefined) throw new Error(`archive.yml has no step ${job}.${step}`);
  return run;
}

function run(b: Box, code: string, env: Readonly<Record<string, string>>): Outcome {
  const result = Bun.spawnSync(["bash", "-c", code], {
    cwd: b.dir,
    env: { PATH: `${join(b.dir, "bin")}:${process.env.PATH ?? ""}`, FAKE_GH: b.gh, RUNNER_TEMP: b.temp, GITHUB_OUTPUT: join(b.dir, "github-output"), GITHUB_REPOSITORY: REPO, ...env },
  });
  const calls = readFileSync(join(b.gh, "calls"), "utf8").split("\n").filter((line) => line !== "");
  return { code: result.exitCode, log: `${result.stdout.toString()}${result.stderr.toString()}`, calls, output: readFileSync(join(b.dir, "github-output"), "utf8") };
}

describe("archive.yml: settle", () => {
  const decide = (b: Box): Outcome => run(b, script("settle", "decide"), { NETWORK: "devnet", DAY });

  test("archives a day the gateways listed to the end, not archived yet", () => {
    const b = box();
    writeFileSync(join(b.temp, "archive", "result.json"), report());
    const outcome = decide(b);
    expect(outcome.code).toBe(0);
    expect(outcome.output).toBe("status=archive\n");
  });

  test("skips a day already under results/", () => {
    const b = box();
    writeFileSync(join(b.temp, "archive", "result.json"), report());
    mkdirSync(join(b.dir, "results", "devnet"), { recursive: true });
    writeFileSync(join(b.dir, TARGET), report());
    expect(decide(b).output).toBe("status=skip\n");
  });

  test("skips, with a warning, a day the gateways did not list to the end", () => {
    const b = box();
    writeFileSync(join(b.temp, "archive", "result.json"), report({ source: { complete: false } }));
    const outcome = decide(b);
    expect(outcome.code).toBe(0);
    expect(outcome.output).toBe("status=skip\n");
    expect(outcome.log).toContain("::warning::");
  });
});

describe("archive.yml: commit", () => {
  const commit = (b: Box, env: Readonly<Record<string, string>> = {}): Outcome =>
    run(b, script("commit", "commit"), { NETWORK: "devnet", DAY, GH_TOKEN: "test-token", ...env });

  test("writes results/<network>/<day>.json once, through the contents API", () => {
    const b = box();
    writeFileSync(join(b.temp, "archive", "result.json"), report());
    const outcome = commit(b);
    expect(outcome.code).toBe(0);
    expect(outcome.calls).toEqual([`api -X PUT repos/${REPO}/contents/${TARGET} --input ${b.temp}/archive/body.json --jq .commit.sha`]);
    const body = JSON.parse(readFileSync(join(b.gh, "body.json"), "utf8")) as { message: string; content: string };
    expect(Object.keys(body).sort()).toEqual(["content", "message"]);
    expect(body.message).toBe(`chore: archive devnet day ${DAY}`);
    expect(Buffer.from(body.content, "base64").toString("utf8")).toBe(report());
  });

  test.each([
    ["an unknown network", { NETWORK: "testnet" }, report()],
    ["a day that is not a number", { DAY: "1;true" }, report()],
    ["a report of another day", {}, report({ day: 1 })],
    ["a report of another network", {}, report({ network: "mainnet" })],
  ] as const)("refuses %s and calls nothing", (_, env, text) => {
    const b = box();
    writeFileSync(join(b.temp, "archive", "result.json"), text);
    const outcome = commit(b, env);
    expect(outcome.code).not.toBe(0);
    expect(outcome.calls).toEqual([]);
  });

  test("runs after settle says archive, with no checkout and no repository code", () => {
    const job = archive().jobs?.commit;
    expect(job?.needs).toBe("settle");
    expect(String(job?.if)).toContain("needs.settle.outputs.status == 'archive'");
    for (const step of job?.steps ?? []) {
      expect(step.uses?.startsWith("actions/checkout@") ?? false).toBe(false);
      expect(step.run?.includes("bun ") ?? false).toBe(false);
    }
  });
});

describe("archive.yml: keepalive", () => {
  const keepalive = (states: readonly string[]): Outcome => run(box(states), script("keepalive", "enable"), { GH_TOKEN: "test-token" });
  const enabled = (o: Outcome): string[] => o.calls.filter((c) => c.endsWith("/enable")).map((c) => c.split("/").at(-2) ?? "");
  const asked = (o: Outcome): string[] => o.calls.filter((c) => c.endsWith("--jq .state")).map((c) => c.split(" ")[1]?.split("/").at(-1) ?? "");

  test("asks the state of every scheduled workflow of the repository", () => {
    const outcome = keepalive(scheduledFiles().map((file) => `${file} active`));
    expect(outcome.code).toBe(0);
    expect(asked(outcome).sort()).toEqual(scheduledFiles());
    expect(enabled(outcome).sort()).toEqual(scheduledFiles());
  });

  test("re-enables an active or inactive workflow and leaves one disabled by hand", () => {
    const outcome = keepalive(["archive.yml active", "pay.yml disabled_inactivity", "verify.yml disabled_manually", "watch.yml active"]);
    expect(outcome.code).toBe(0);
    expect(enabled(outcome)).toEqual(["archive.yml", "pay.yml", "watch.yml"]);
    expect(outcome.log).toContain("::warning::verify.yml");
  });

  test("fails on an unknown state or an unreadable workflow, after enabling the others", () => {
    const outcome = keepalive(["archive.yml active", "pay.yml disabled_fork", "watch.yml active"]);
    expect(outcome.code).not.toBe(0);
    expect(enabled(outcome)).toEqual(["archive.yml", "watch.yml"]);
    expect(outcome.log).toContain("::error::pay.yml");
    expect(outcome.log).toContain("::error::verify.yml");
  });
});
