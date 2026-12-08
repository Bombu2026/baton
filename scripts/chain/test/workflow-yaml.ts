import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Reads the workflows of the repository. The YAML is parsed by Bun itself: no dependency.
export const ROOT = join(import.meta.dir, "../../..");
export const WORKFLOW_DIR = join(ROOT, ".github/workflows");
export const ACTION_DIR = join(ROOT, ".github/actions");

export type Json = Readonly<Record<string, unknown>>;
export interface Step {
  readonly id?: string;
  readonly uses?: string;
  readonly run?: string;
  readonly with?: Json;
  readonly env?: Json;
  readonly if?: string;
}
export interface Job {
  readonly "runs-on"?: unknown;
  readonly permissions?: unknown;
  readonly steps?: readonly Step[];
  readonly concurrency?: unknown;
  readonly "timeout-minutes"?: unknown;
  readonly needs?: unknown;
  readonly if?: unknown;
  readonly uses?: unknown;
}
export interface Workflow {
  readonly on?: unknown;
  readonly permissions?: unknown;
  readonly concurrency?: unknown;
  readonly jobs?: Readonly<Record<string, Job>>;
}

export const readText = (path: string): string => readFileSync(path, "utf8");
export const parseWorkflow = (text: string): Workflow => Bun.YAML.parse(text) as Workflow;

/** Every .yml and .yaml file of the directory, sorted: a new workflow cannot slip past the rules. */
export const workflowFiles = (dir: string = WORKFLOW_DIR): string[] =>
  readdirSync(dir)
    .filter((file) => /\.ya?ml$/.test(file))
    .sort();
export const workflowText = (file: string): string => readText(join(WORKFLOW_DIR, file));
export const workflow = (file: string): Workflow => parseWorkflow(workflowText(file));
export const jobsOf = (w: Workflow): [string, Job][] => Object.entries(w.jobs ?? {});

export function triggersOf(w: Workflow): string[] {
  if (typeof w.on === "string") return [w.on];
  if (Array.isArray(w.on)) return w.on.map(String);
  return w.on !== null && typeof w.on === "object" ? Object.keys(w.on) : [];
}

export const scheduledFiles = (): string[] => workflowFiles().filter((file) => triggersOf(workflow(file)).includes("schedule"));
