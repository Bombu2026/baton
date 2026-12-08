import type { BunPlugin } from "bun";
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GAMES_SPECIFIER } from "@baton/verifier";
import {
  ACTION_DIR,
  LOCKFILE,
  ROOT,
  jobsOf,
  parseWorkflow,
  readLockfile,
  readText,
  scheduledFiles,
  triggerConfig,
  triggersOf,
  workflow,
  workflowFiles,
  workflowText,
  type Json,
  type Step,
  type Workflow,
} from "./workflow-yaml";

// Rules every workflow of the repository follows (research/plan/launch.md §4). The files come from
// the directory listing, so a workflow added later meets them the day it lands.
// An official action names a full version tag or a SHA. gh actions-lock rewrites a bare SHA to its
// tag and pins the commit in actions.lock, which the runner enforces (finding WF-06).
const OFFICIAL_ACTION = /^actions\/[a-z-]+@(?:v\d+\.\d+\.\d+|[0-9a-f]{40})$/;
const LOCKED_COMMIT = /^sha1-[0-9a-f]{40}$/;
const LOCAL_ACTION = /^\.\/\.github\/actions\/[a-z-]+$/;
const SETUP_BUN_STEP = "./.github/actions/setup-bun";
const RUNNER = "ubuntu-24.04";
const FORBIDDEN_TRIGGERS = ["pull_request_target", "workflow_run", "issue_comment"] as const;
const ALLOWED_TRIGGERS = new Set(["schedule", "workflow_dispatch", "push", "pull_request"]);
const SCHEDULED_TRIGGERS = new Set(["schedule", "workflow_dispatch"]);
const PUSH_TO_MAIN = { branches: ["main"] };
const SECRET_REF = /\bsecrets\b(?:\.([A-Za-z0-9_]+))?/g;
// One bun or bunx command of a script: it ends at a new line, a pipe, a redirection, `;`, `&` or `)`.
const BUN_COMMAND = /(?:^|[\s;&|(])(bunx?\s[^\n;&|)<>]*)/g;
const INSTALL_COMMAND = /^bun (?:install|i|add|update)\b/;
const FROZEN_INSTALL = "bun install --frozen-lockfile";
const NO_INSTALL = /^bun --no-install\s/;
const ACTIONS_OWNER_ID = 44036562; // github.com/actions, from `gh api orgs/actions`
const GH_ACTIONS_LOCK = { version: "v0.5.1", linuxAmd64Sha256: "94009f287cfcc046ff371824824c203a8a44c981ca2dac344052744897c29c3a" };

// Every right above read, every secret and every environment is named here with the one job that holds it.
const WRITE_GRANTS: Readonly<Record<string, Readonly<Record<string, Json>>>> = {
  "archive.yml": { commit: { contents: "write" }, keepalive: { actions: "write" } },
  "pages.yml": { deploy: { pages: "write", "id-token": "write" } },
};
const SECRET_HOLDERS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  "pay.yml": { sign: ["BATON_RESULT_KEY_DEVNET"] },
};
const ENVIRONMENTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "pay.yml": { sign: "pay" },
  "pages.yml": { deploy: "github-pages" },
};

type Check = (file: string, w: Workflow, text: string) => string[];
interface BunCall {
  readonly index: number;
  readonly command: string;
}
const stepsOf = (w: Workflow): [string, Step][] => jobsOf(w).flatMap(([id, job]) => (job.steps ?? []).map((s): [string, Step] => [id, s]));
const secretsIn = (value: unknown): string[] => [...JSON.stringify(value ?? null).matchAll(SECRET_REF)].map((m) => m[1] ?? "*");
const bunCommands = (run: string | undefined): string[] => [...(run ?? "").matchAll(BUN_COMMAND)].map((m) => (m[1] ?? "").trim());
const namesAnException = (file: string): boolean => [WRITE_GRANTS, SECRET_HOLDERS, ENVIRONMENTS].some((table) => table[file] !== undefined);
const packageScripts = (): Readonly<Record<string, string>> => (JSON.parse(readText(join(ROOT, "package.json"))) as { scripts: Record<string, string> }).scripts;

function environmentName(value: unknown): string {
  if (value === undefined) return "none";
  return value !== null && typeof value === "object" ? String((value as Json).name) : String(value);
}

const permissions: Check = (file, w) => [
  ...(Bun.deepEquals(w.permissions, {}) ? [] : [`${file}: permissions: {} must open the file`]),
  ...jobsOf(w).flatMap(([id, job]) => {
    const granted = job.permissions;
    if (granted === null || typeof granted !== "object") return [`${file}/${id}: permissions must be listed per job`];
    const expected = WRITE_GRANTS[file]?.[id];
    if (expected !== undefined) return Bun.deepEquals(granted, expected) ? [] : [`${file}/${id}: permissions must be ${JSON.stringify(expected)}`];
    return Object.entries(granted)
      .filter(([, level]) => level !== "read")
      .map(([scope]) => `${file}/${id}: ${scope} must be read`);
  }),
];

const runners: Check = (file, w) =>
  jobsOf(w).flatMap(([id, job]) => [
    ...(job["runs-on"] === RUNNER ? [] : [`${file}/${id}: runs-on must be ${RUNNER}`]),
    ...(typeof job["timeout-minutes"] === "number" ? [] : [`${file}/${id}: timeout-minutes must be set`]),
  ]);

const triggers: Check = (file, w, text) => {
  const on = triggersOf(w);
  const forbidden: readonly string[] = FORBIDDEN_TRIGGERS;
  return [
    ...FORBIDDEN_TRIGGERS.filter((t) => on.includes(t) || text.includes(t)).map((t) => `${file}: ${t} is forbidden`),
    ...on.filter((t) => !ALLOWED_TRIGGERS.has(t) && !forbidden.includes(t)).map((t) => `${file}: ${t} is not an allowed trigger`),
    ...(on.includes("push") && !Bun.deepEquals(triggerConfig(w, "push"), PUSH_TO_MAIN) ? [`${file}: push must name branches [main] and nothing else`] : []),
    ...(on.includes("pull_request") && namesAnException(file) ? [`${file}: pull_request runs next to a write right, a secret or an environment`] : []),
  ];
};

const environments: Check = (file, w) =>
  jobsOf(w).flatMap(([id, job]) => {
    const expected = ENVIRONMENTS[file]?.[id] ?? "none";
    const found = environmentName(job.environment);
    return found === expected ? [] : [`${file}/${id}: environment ${found} where ${expected} is expected`];
  });

const actions: Check = (file, w, text) => [
  ...jobsOf(w).flatMap(([id, job]) => (job.uses === undefined ? [] : [`${file}/${id}: reusable workflows are forbidden`])),
  ...stepsOf(w).flatMap(([id, step]) => {
    if (step.uses === undefined) return [];
    const pinned = OFFICIAL_ACTION.test(step.uses) || LOCAL_ACTION.test(step.uses) ? [] : [`${file}/${id}: ${step.uses} is not an official action at a full version or SHA`];
    const checkout = step.uses.startsWith("actions/checkout@") && step.with?.["persist-credentials"] !== false;
    return [...pinned, ...(checkout ? [`${file}/${id}: checkout must set persist-credentials: false`] : [])];
  }),
  ...(/setup-bun@|actions\/cache/.test(text) ? [`${file}: setup-bun and actions/cache are forbidden`] : []),
];

const injections: Check = (file, w) =>
  stepsOf(w)
    .filter(([, step]) => [step.run, step.with?.script].some((code) => typeof code === "string" && code.includes("${{")))
    .map(([id]) => `${file}/${id}: \${{ }} is interpolated into code`);

const secrets: Check = (file, w) => [
  ...(secretsIn({ ...w, jobs: null }).length === 0 ? [] : [`${file}: secrets outside a job`]),
  ...jobsOf(w).flatMap(([id, job]) => {
    const found = secretsIn(job);
    return Bun.deepEquals(found, [...(SECRET_HOLDERS[file]?.[id] ?? [])]) ? [] : [`${file}/${id}: secrets ${found.join(",")} not allowed`];
  }),
];

// WF-07: a job either installs the locked dependencies before any other bun command, or runs every
// command with --no-install, so that Bun never fetches a package from npm while the job runs.
const bun: Check = (file, w) =>
  jobsOf(w).flatMap(([id, job]) => {
    const steps = job.steps ?? [];
    const calls: BunCall[] = steps.flatMap((step, index) => bunCommands(step.run).map((command) => ({ index, command })));
    const first = calls[0];
    if (first === undefined) return [];
    const setup = steps.findIndex((s) => s.uses === SETUP_BUN_STEP);
    const installs = calls.filter((c) => INSTALL_COMMAND.test(c.command));
    const bunx = calls.filter((c) => c.command.startsWith("bunx"));
    const frozen = installs.some((c) => c.command === FROZEN_INSTALL);
    return [
      ...(setup !== -1 && setup < first.index ? [] : [`${file}/${id}: bun runs before the pinned local installer`]),
      ...bunx.map((c) => `${file}/${id}: ${c.command} may fetch a package: use bun run`),
      ...installs.filter((c) => c.command !== FROZEN_INSTALL).map((c) => `${file}/${id}: ${c.command} must be ${FROZEN_INSTALL}`),
      ...(frozen && first.command !== FROZEN_INSTALL ? [`${file}/${id}: bun runs before ${FROZEN_INSTALL}`] : []),
      ...(installs.length > 0
        ? []
        : calls.filter((c) => !NO_INSTALL.test(c.command) && !bunx.includes(c)).map((c) => `${file}/${id}: ${c.command} runs with no installed dependency and no --no-install`)),
    ];
  });

function violations(file: string, text: string): string[] {
  const w = parseWorkflow(text);
  return [permissions, runners, triggers, environments, actions, injections, secrets, bun].flatMap((check) => check(file, w, text));
}

// The workflow of finding WF-04: every line breaks a rule.
const PLANTED = `name: ci
on:
  pull_request_target:
  workflow_run:
    workflows: [pay]
  issue_comment:
permissions: write-all
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: \${{ github.event.pull_request.head.sha }}
      - uses: someone/third-party@main
      - run: echo "\${{ github.event.pull_request.title }}"
      - env:
          KEY: \${{ secrets.BATON_RESULT_KEY_DEVNET }}
        run: bun test
`;

// The rules of the public repository: triggers beyond the schedule, environments and installs.
const PLANTED_PUBLIC = `on:
  push:
    tags: ["v*"]
  release:
permissions: {}
jobs:
  build:
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    environment: pay
    permissions:
      contents: read
    steps:
      - uses: ./.github/actions/setup-bun
      - run: bun install
      - run: bunx tsc --noEmit
      - run: bun test
  site:
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    permissions:
      contents: read
    steps:
      - uses: ./.github/actions/setup-bun
      - run: day="$(bun scripts/chain/day.ts closed)"
      - run: bun install --frozen-lockfile
`;

describe("every workflow file", () => {
  test("is listed from the directory, .yml and .yaml alike", () => {
    const dir = mkdtempSync(join(tmpdir(), "baton-workflows-"));
    try {
      for (const name of ["b.yaml", "a.yml", "notes.md", "c.yml.bak", "actions.lock"]) writeFileSync(join(dir, name), "");
      expect(workflowFiles(dir)).toEqual(["a.yml", "b.yaml"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(workflowFiles()).toEqual(expect.arrayContaining(["archive.yml", "ci.yml", "pages.yml", "pay.yml", "verify.yml", "watch.yml"]));
  });

  test.each(workflowFiles())("%s follows the common rules", (file) => {
    expect(violations(file, workflowText(file))).toEqual([]);
  });

  test("a planted workflow breaks every rule and each break is reported", () => {
    const expected = [
      "ci.yml: permissions: {} must open the file",
      "ci.yml/test: permissions must be listed per job",
      "ci.yml/test: runs-on must be ubuntu-24.04",
      "ci.yml/test: timeout-minutes must be set",
      "ci.yml: pull_request_target is forbidden",
      "ci.yml: workflow_run is forbidden",
      "ci.yml: issue_comment is forbidden",
      "ci.yml/test: actions/checkout@v4 is not an official action at a full version or SHA",
      "ci.yml/test: checkout must set persist-credentials: false",
      "ci.yml/test: someone/third-party@main is not an official action at a full version or SHA",
      "ci.yml/test: ${{ }} is interpolated into code",
      "ci.yml/test: secrets BATON_RESULT_KEY_DEVNET not allowed",
      "ci.yml/test: bun runs before the pinned local installer",
      "ci.yml/test: bun test runs with no installed dependency and no --no-install",
    ];
    expect(violations("ci.yml", PLANTED).sort()).toEqual(expected.sort());
  });

  test("a planted public workflow reports its triggers, its environment and its installs", () => {
    const expected = [
      "x.yml: release is not an allowed trigger",
      "x.yml: push must name branches [main] and nothing else",
      "x.yml/build: environment pay where none is expected",
      "x.yml/build: bun install must be bun install --frozen-lockfile",
      "x.yml/build: bunx tsc --noEmit may fetch a package: use bun run",
      "x.yml/site: bun runs before bun install --frozen-lockfile",
    ];
    expect(violations("x.yml", PLANTED_PUBLIC).sort()).toEqual(expected.sort());
  });

  test.each(["archive.yml", "pages.yml", "pay.yml"])("%s refuses pull_request next to its named rights", (file) => {
    const text = workflowText(file).replace(/^on:\n/m, "on:\n  pull_request:\n");
    expect(violations(file, text)).toEqual([`${file}: pull_request runs next to a write right, a secret or an environment`]);
  });

  test("secrets reached as a whole and reusable workflows are reported", () => {
    const text = `on: push\npermissions: {}\njobs:\n  a:\n    uses: actions/x/.github/workflows/y.yml@main\n    secrets: inherit\n    permissions: {}\n    runs-on: ubuntu-24.04\n    timeout-minutes: 5\n  b:\n    permissions: {}\n    runs-on: ubuntu-24.04\n    timeout-minutes: 5\n    steps:\n      - env:\n          ALL: \${{ toJSON(secrets) }}\n        run: "true"\n`;
    expect(violations("x.yml", text).sort()).toEqual(
      ["x.yml: push must name branches [main] and nothing else", "x.yml/a: reusable workflows are forbidden", "x.yml/a: secrets * not allowed", "x.yml/b: secrets * not allowed"].sort(),
    );
  });

  test("each named exception points at a job that exists", () => {
    for (const [file, jobs] of [...Object.entries(WRITE_GRANTS), ...Object.entries(SECRET_HOLDERS), ...Object.entries(ENVIRONMENTS)]) {
      const ids = jobsOf(workflow(file)).map(([id]) => id);
      for (const id of Object.keys(jobs)) expect([file, id, ids.includes(id)]).toEqual([file, id, true]);
    }
  });
});

describe("bun with no installed dependency", () => {
  const scripts = [
    ...new Set(
      workflowFiles()
        .flatMap((file) => stepsOf(workflow(file)).flatMap(([, step]) => bunCommands(step.run)))
        .filter((command) => NO_INSTALL.test(command))
        .map((command) => command.split(/\s+/)[2] ?? ""),
    ),
  ].sort();

  test("runs the chain scripts and the verifier", () => {
    expect(scripts).toEqual(["packages/verifier/src/cli.ts", "scripts/chain/day.ts", "scripts/chain/pay.ts", "scripts/chain/watch.ts"]);
  });

  test("they, and the games the verifier imports at run time, load no file from node_modules", async () => {
    const entrypoints = [...scripts.map((script) => join(ROOT, script)), Bun.resolveSync(GAMES_SPECIFIER, ROOT)];
    const loaded: string[] = [];
    const recordLoads: BunPlugin = {
      name: "record-loads",
      setup(builder) {
        builder.onLoad({ filter: /./ }, ({ path }) => void loaded.push(path));
      },
    };
    const build = await Bun.build({ entrypoints, target: "bun", throw: false, plugins: [recordLoads] });
    expect(build.logs.map(String)).toEqual([]);
    expect(build.success).toBe(true);
    expect(loaded.length).toBeGreaterThan(entrypoints.length);
    expect(loaded.filter((path) => path.includes("/node_modules/"))).toEqual([]);
  });
});

describe("actions.lock", () => {
  const remoteUses = (file: string): string[] =>
    [...new Set(stepsOf(workflow(file)).flatMap(([, step]) => (step.uses === undefined || LOCAL_ACTION.test(step.uses) ? [] : [step.uses])))].sort();

  test("is written by gh actions-lock, never by hand", () => {
    expect(readText(LOCKFILE).split("\n")[0]).toBe("# This file is machine-generated by `gh actions-lock`.");
  });

  test("lists each workflow with the actions it calls", () => {
    const expected = Object.fromEntries(workflowFiles().map((file): [string, string[]] => [`.github/workflows/${file}`, remoteUses(file)]).filter(([, uses]) => uses.length > 0));
    const listed = Object.fromEntries(Object.entries(readLockfile().workflows ?? {}).map(([path, uses]): [string, string[]] => [path, [...uses].sort()]));
    expect(listed).toEqual(expected);
  });

  test("locks every action it reaches, direct or not, to a commit of the actions organisation", () => {
    const dependencies = readLockfile().dependencies ?? {};
    const reached = [...workflowFiles().flatMap(remoteUses), ...Object.values(dependencies).flatMap((entry) => entry.uses ?? [])];
    expect(Object.keys(dependencies).sort()).toEqual([...new Set(reached)].sort());
    for (const [key, entry] of Object.entries(dependencies)) {
      const ref = key.slice(key.indexOf("@") + 1);
      const sha = /^[0-9a-f]{40}$/.test(ref) ? `sha1-${ref}` : entry.commit;
      expect([key, OFFICIAL_ACTION.test(key), entry.owner_id, LOCKED_COMMIT.test(entry.commit ?? ""), entry.commit]).toEqual([key, true, ACTIONS_OWNER_ID, true, sha]);
      if (ref.startsWith("v")) expect([key, entry.ref]).toEqual([key, ref]);
    }
  });
});

describe.each(scheduledFiles())("scheduled %s", (file) => {
  const w = workflow(file);
  const concurrencies = [w.concurrency, ...jobsOf(w).map(([, job]) => job.concurrency)].filter((c) => c !== undefined) as Json[];

  test("triggers on schedule and workflow_dispatch only", () => {
    for (const trigger of triggersOf(w)) expect([trigger, SCHEDULED_TRIGGERS.has(trigger)]).toEqual([trigger, true]);
  });

  test("crons avoid minute :00, start after 02:00 UTC and use several slots", () => {
    const crons = ((w.on as Json).schedule as { cron: string }[]).map((s) => s.cron);
    expect(crons.length).toBeGreaterThanOrEqual(3);
    for (const cron of crons) {
      const [minute, hour, ...rest] = cron.split(" ");
      expect([cron, /^[1-5]?[0-9]$/.test(minute!) && Number(minute) !== 0]).toEqual([cron, true]);
      expect([cron, /^\d{1,2}$/.test(hour!) && Number(hour) >= 2 && Number(hour) <= 23]).toEqual([cron, true]);
      expect([cron, rest]).toEqual([cron, ["*", "*", "*"]]);
    }
  });

  test("concurrency never cancels a run in progress", () => {
    expect(concurrencies.length).toBeGreaterThan(0);
    for (const c of concurrencies) expect(c["cancel-in-progress"]).toBe(false);
  });
});

describe("pay", () => {
  const w = workflow("pay.yml");
  const sign = w.jobs?.sign;

  test("the signing job waits for the plan, runs one per day and refuses mainnet", () => {
    expect(sign?.needs).toBe("compute");
    expect(String(sign?.if)).toContain("needs.compute.outputs.status == 'ready'");
    const c = sign?.concurrency as Json;
    expect(String(c.group)).toContain("needs.compute.outputs.day");
    expect(c["cancel-in-progress"]).toBe(false);
    const guard = (sign?.steps ?? []).find((s) => s.run?.includes("BATON_RESULT_KEY") !== true && s.run?.includes("devnet"));
    expect(guard?.run).toMatch(/\[ "\$CLUSTER" = devnet \]|"\$CLUSTER" != devnet/);
    const compute = JSON.stringify(w.jobs?.compute);
    expect(compute).toContain("github.event.repository.private");
    expect(compute).toContain("mainnet");
  });

  test("only the signing job enters the environment pay, which holds the key, with no deployment record", () => {
    expect(sign?.environment).toEqual({ name: "pay", deployment: false });
    expect(w.jobs?.compute?.environment).toBeUndefined();
  });

  test("the key reaches the script as a file path, written with umask 077 and removed", () => {
    const step = (sign?.steps ?? []).find((s) => s.run?.includes("--key") === true);
    expect(step?.env?.BATON_RESULT_KEY).toBe("${{ secrets.BATON_RESULT_KEY_DEVNET }}");
    expect(step?.run).toContain("umask 077");
    expect(step?.run).toMatch(/trap '[^']*rm -f/);
    expect(step?.run).not.toMatch(/echo "?\$BATON_RESULT_KEY/);
  });
});

// CI-01: an environment secret wins over a repository secret of the same name. A key rotated at
// the repository level never reaches `sign`, and State refuses the stale one. The step runs here
// under bash, with a fake `bun` that answers as scripts/chain/pay.ts would.
describe("pay: the signing step", () => {
  const FAKE_BUN = ["#!/bin/bash", 'printf "%s\\n" "$FAKE_BUN_STDOUT"', 'exit "$FAKE_BUN_CODE"', ""].join("\n");
  const ENVIRONMENT_FIX = "gh secret set BATON_RESULT_KEY_DEVNET --env pay";
  const run = (workflow("pay.yml").jobs?.sign?.steps ?? []).find((s) => s.run?.includes("--key") === true)?.run ?? "exit 99";

  interface Signed {
    readonly code: number;
    readonly log: string;
    readonly keyLeft: boolean;
  }

  function sign(status: string, code: number): Signed {
    const dir = mkdtempSync(join(tmpdir(), "baton-sign-"));
    try {
      const temp = join(dir, "runner");
      mkdirSync(join(dir, "bin"));
      mkdirSync(join(temp, "pay"), { recursive: true });
      writeFileSync(join(dir, "bin", "bun"), FAKE_BUN, { mode: 0o755 });
      const env = { PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`, RUNNER_TEMP: temp, CLUSTER: "devnet", DAY: "20794", BATON_RESULT_KEY: "test-key" };
      const result = Bun.spawnSync(["bash", "-c", run], { cwd: dir, env: { ...env, FAKE_BUN_STDOUT: JSON.stringify({ status }), FAKE_BUN_CODE: String(code) } });
      return { code: result.exitCode, log: `${result.stdout.toString()}${result.stderr.toString()}`, keyLeft: existsSync(join(temp, "result-key")) };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  test("a key State refuses fails with the fix: set the key in the environment pay", () => {
    const outcome = sign("not-result-key", 1);
    expect(outcome.code).toBe(1);
    expect(outcome.log).toContain('{"status":"not-result-key"}');
    expect(outcome.log.split("\n").filter((line) => line.startsWith("::error::") && line.includes(ENVIRONMENT_FIX))).toHaveLength(1);
    expect(outcome.keyLeft).toBe(false);
  });

  test.each([
    ["paid", 0],
    ["already-paid", 0],
    ["send-failed", 1],
  ] as const)("%s keeps the exit code of pay.ts and says nothing about the environment", (status, code) => {
    const outcome = sign(status, code);
    expect(outcome.code).toBe(code);
    expect(outcome.log).toContain(`{"status":"${status}"}`);
    expect(outcome.log).not.toContain(ENVIRONMENT_FIX);
    expect(outcome.keyLeft).toBe(false);
  });
});

describe("verify", () => {
  // The line the run logs: the filter of its jq call, run on reports the verifier writes.
  const logLine = (report: unknown): unknown => {
    const run = (workflow("verify.yml").jobs?.verify?.steps ?? []).map((step) => step.run ?? "").find((text) => text.includes("jq -c")) ?? "";
    const filter = /jq -c '([^']+)'/.exec(run)?.[1] ?? "";
    const jq = Bun.spawnSync(["jq", "-c", filter], { stdin: new TextEncoder().encode(JSON.stringify(report)) });
    if (jq.exitCode !== 0) throw new Error(`jq ${filter}: ${jq.stderr.toString()}`);
    return JSON.parse(jq.stdout.toString());
  };
  const report = { day: 20_795, network: "devnet", complete: true, payable: { id: "r", wallet: "w" }, digest: "d", source: { complete: true } };

  test("logs a day as complete only when the ranking and the gateways both are, as pay reads it", () => {
    expect(logLine(report)).toEqual({ day: 20_795, network: "devnet", complete: true, blocked: null, payable: "w", digest: "d" });
    expect(logLine({ ...report, source: { complete: false } })).toMatchObject({ complete: false });
    expect(logLine({ ...report, complete: false, payable: null, blocked: "saturated" })).toMatchObject({ complete: false, blocked: "saturated", payable: null });
  });
});

describe("ci", () => {
  const w = workflow("ci.yml");
  const runsOf = (job: string): string[] => (w.jobs?.[job]?.steps ?? []).flatMap((step) => (step.run === undefined ? [] : [step.run.trim()]));

  test("runs on every push to main and every pull request, with no secret", () => {
    expect(triggersOf(w).sort()).toEqual(["pull_request", "push"]);
    expect(secretsIn(w)).toEqual([]);
  });

  test("checks actions.lock with a pinned gh-actions-lock whose SHA-256 is checked before it runs", () => {
    const step = (w.jobs?.lockfile?.steps ?? []).find((s) => s.run?.includes("gh actions-lock --verify") === true);
    expect(step?.env).toEqual({ GH_TOKEN: "${{ github.token }}", LOCK_VERSION: GH_ACTIONS_LOCK.version, LOCK_SHA256: GH_ACTIONS_LOCK.linuxAmd64Sha256 });
    const run = step?.run ?? "";
    const install = run.indexOf('gh extension install github/gh-actions-lock --pin "$LOCK_VERSION"');
    const check = run.indexOf("sha256sum -c");
    expect(install).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(install);
    expect(run.indexOf("gh actions-lock --verify")).toBeGreaterThan(check);
  });

  test("installs the locked dependencies, then type-checks and runs every test", () => {
    expect(runsOf("test")).toEqual([FROZEN_INSTALL, "bun --bun run typecheck", "bun test"]);
    expect(packageScripts().typecheck).toBe("tsc --noEmit");
  });
});

describe("pages", () => {
  const w = workflow("pages.yml");
  const build = w.jobs?.build;
  const deploy = w.jobs?.deploy;

  test("builds the devnet site on every push to main, or by hand", () => {
    expect(triggersOf(w).sort()).toEqual(["push", "workflow_dispatch"]);
    const step = (build?.steps ?? []).find((s) => s.run?.includes("run build") === true);
    expect(step?.run?.trim()).toBe("bun --bun run build");
    expect(step?.env).toEqual({ VITE_BATON_NETWORK: "devnet" });
    expect(packageScripts().build).toBe("vite build apps/site");
    const upload = (build?.steps ?? []).find((s) => s.uses?.startsWith("actions/upload-pages-artifact@") === true);
    expect(upload?.with?.path).toBe("apps/site/dist");
  });

  test("deploys from a job that runs no repository code, through the github-pages environment", () => {
    expect(deploy?.needs).toBe("build");
    expect(deploy?.environment).toEqual({ name: "github-pages", url: "${{ steps.deployment.outputs.page_url }}" });
    expect((deploy?.steps ?? []).map((s) => [s.id, s.uses?.split("@")[0], s.run])).toEqual([["deployment", "actions/deploy-pages", undefined]]);
  });

  test("the devnet build links its files by relative paths, so it works under /baton/", () => {
    const out = mkdtempSync(join(tmpdir(), "baton-pages-"));
    try {
      const result = Bun.spawnSync([process.execPath, "--bun", "run", "build", "--outDir", out, "--emptyOutDir"], { cwd: ROOT, env: { ...process.env, VITE_BATON_NETWORK: "devnet" } });
      expect(result.exitCode).toBe(0);
      const html = readText(join(out, "index.html"));
      expect(html).toContain("connect-src 'self' https://api.devnet.solana.com");
      const assets = readdirSync(join(out, "assets")).map((name) => readText(join(out, "assets", name)));
      const links = [...html.matchAll(/\s(?:src|href)="([^"]+)"/g), ...assets.flatMap((text) => [...text.matchAll(/url\(\s*["']?([^"')]+)/g)])].map((m) => m[1] ?? "");
      expect(links.length).toBeGreaterThan(3);
      expect(links.filter((link) => /^(?:\/|(?!data:)[a-z][a-z0-9+.-]*:)/i.test(link))).toEqual([]);
      expect(assets.filter((text) => /["'`]\/(?:assets|img|fonts)\//.test(text))).toEqual([]);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});

describe("local actions", () => {
  const actionFiles = readdirSync(ACTION_DIR).map((name) => join(ACTION_DIR, name, "action.yml"));

  test.each(actionFiles)("%s is composite, with no action inside and no ${{ }}", (path) => {
    const action = Bun.YAML.parse(readText(path)) as { runs: { using: string; steps: Step[] } };
    expect(action.runs.using).toBe("composite");
    for (const step of action.runs.steps) expect(step.uses).toBeUndefined();
    expect(readText(path)).not.toContain("${{");
  });

  test("setup-bun downloads a pinned Bun release and checks its SHA-256 before use", () => {
    const action = Bun.YAML.parse(readText(join(ROOT, ".github/actions/setup-bun/action.yml"))) as { runs: { steps: Step[] } };
    const step = action.runs.steps.find((s) => s.run?.includes("sha256sum -c") === true);
    expect(step?.env?.BUN_VERSION).toBe("1.4.2");
    expect(step?.env?.BUN_SHA256).toBe("c678040f14fe0440eb839d37cbd0ce4c051a32da72806ac97de6a6aab6bf728f");
    expect(step?.run).toContain("https://github.com/oven-sh/bun/releases/download/bun-v$BUN_VERSION/");
    const run = step?.run ?? "";
    expect(run.indexOf("sha256sum -c")).toBeLessThan(run.indexOf("unzip"));
  });
});
