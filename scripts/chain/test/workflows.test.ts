import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ACTION_DIR, ROOT, jobsOf, parseWorkflow, readText, scheduledFiles, triggersOf, workflow, workflowFiles, workflowText, type Json, type Step, type Workflow } from "./workflow-yaml";

// Rules every workflow of the repository follows (research/plan/launch.md §4). The files come from
// the directory listing, so a workflow added later meets them the day it lands.
const OFFICIAL_ACTION = /^actions\/[a-z-]+@[0-9a-f]{40}$/;
const LOCAL_ACTION = /^\.\/\.github\/actions\/[a-z-]+$/;
const SETUP_BUN_STEP = "./.github/actions/setup-bun";
const RUNNER = "ubuntu-24.04";
const FORBIDDEN_TRIGGERS = ["pull_request_target", "workflow_run", "issue_comment"] as const;
const SCHEDULED_TRIGGERS = new Set(["schedule", "workflow_dispatch"]);
const SECRET_REF = /\bsecrets\b(?:\.([A-Za-z0-9_]+))?/g;
const RUNS_BUN = /(^|[\s;&|(])bun\s/m;

// Every right above read, and every secret, is named here with the one job that holds it.
const WRITE_GRANTS: Readonly<Record<string, Readonly<Record<string, Json>>>> = {
  "archive.yml": { commit: { contents: "write" }, keepalive: { actions: "write" } },
};
const SECRET_HOLDERS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  "pay.yml": { sign: ["BATON_RESULT_KEY_DEVNET"] },
};

type Check = (file: string, w: Workflow, text: string) => string[];
const stepsOf = (w: Workflow): [string, Step][] => jobsOf(w).flatMap(([id, job]) => (job.steps ?? []).map((s): [string, Step] => [id, s]));
const secretsIn = (value: unknown): string[] => [...JSON.stringify(value ?? null).matchAll(SECRET_REF)].map((m) => m[1] ?? "*");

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

const triggers: Check = (file, w, text) =>
  FORBIDDEN_TRIGGERS.filter((t) => triggersOf(w).includes(t) || text.includes(t)).map((t) => `${file}: ${t} is forbidden`);

const actions: Check = (file, w, text) => [
  ...jobsOf(w).flatMap(([id, job]) => (job.uses === undefined ? [] : [`${file}/${id}: reusable workflows are forbidden`])),
  ...stepsOf(w).flatMap(([id, step]) => {
    if (step.uses === undefined) return [];
    const pinned = OFFICIAL_ACTION.test(step.uses) || LOCAL_ACTION.test(step.uses) ? [] : [`${file}/${id}: ${step.uses} is not an official action pinned by SHA`];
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

const bun: Check = (file, w) =>
  jobsOf(w).flatMap(([id, job]) => {
    const steps = job.steps ?? [];
    const firstBun = steps.findIndex((s) => s.run !== undefined && RUNS_BUN.test(s.run));
    const setup = steps.findIndex((s) => s.uses === SETUP_BUN_STEP);
    return firstBun === -1 || (setup !== -1 && setup < firstBun) ? [] : [`${file}/${id}: bun runs before the pinned local installer`];
  });

function violations(file: string, text: string): string[] {
  const w = parseWorkflow(text);
  return [permissions, runners, triggers, actions, injections, secrets, bun].flatMap((check) => check(file, w, text));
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

describe("every workflow file", () => {
  test("is listed from the directory, .yml and .yaml alike", () => {
    const dir = mkdtempSync(join(tmpdir(), "baton-workflows-"));
    try {
      for (const name of ["b.yaml", "a.yml", "notes.md", "c.yml.bak"]) writeFileSync(join(dir, name), "");
      expect(workflowFiles(dir)).toEqual(["a.yml", "b.yaml"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(workflowFiles()).toEqual(expect.arrayContaining(["archive.yml", "pay.yml", "verify.yml", "watch.yml"]));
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
      "ci.yml/test: actions/checkout@v4 is not an official action pinned by SHA",
      "ci.yml/test: checkout must set persist-credentials: false",
      "ci.yml/test: someone/third-party@main is not an official action pinned by SHA",
      "ci.yml/test: ${{ }} is interpolated into code",
      "ci.yml/test: secrets BATON_RESULT_KEY_DEVNET not allowed",
      "ci.yml/test: bun runs before the pinned local installer",
    ];
    expect(violations("ci.yml", PLANTED).sort()).toEqual(expected.sort());
  });

  test("secrets reached as a whole and reusable workflows are reported", () => {
    const text = `on: push\npermissions: {}\njobs:\n  a:\n    uses: actions/x/.github/workflows/y.yml@main\n    secrets: inherit\n    permissions: {}\n    runs-on: ubuntu-24.04\n    timeout-minutes: 5\n  b:\n    permissions: {}\n    runs-on: ubuntu-24.04\n    timeout-minutes: 5\n    steps:\n      - env:\n          ALL: \${{ toJSON(secrets) }}\n        run: "true"\n`;
    expect(violations("x.yml", text).sort()).toEqual(["x.yml/a: reusable workflows are forbidden", "x.yml/a: secrets * not allowed", "x.yml/b: secrets * not allowed"]);
  });

  test("each named exception points at a job that exists", () => {
    for (const [file, jobs] of [...Object.entries(WRITE_GRANTS), ...Object.entries(SECRET_HOLDERS)]) {
      const ids = jobsOf(workflow(file)).map(([id]) => id);
      for (const id of Object.keys(jobs)) expect([file, id, ids.includes(id)]).toEqual([file, id, true]);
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
    expect(workflowText("pay.yml")).not.toContain("environment:");
  });

  test("the key reaches the script as a file path, written with umask 077 and removed", () => {
    const step = (sign?.steps ?? []).find((s) => s.run?.includes("--key") === true);
    expect(step?.env?.BATON_RESULT_KEY).toBe("${{ secrets.BATON_RESULT_KEY_DEVNET }}");
    expect(step?.run).toContain("umask 077");
    expect(step?.run).toMatch(/trap '[^']*rm -f/);
    expect(step?.run).not.toMatch(/echo "?\$BATON_RESULT_KEY/);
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
