import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createRegistry, engineId } from "@baton/engine";
import { findForbidden } from "../../../../engine/src/testing/forbidden";
import passTheBatonDefault, { passTheBaton } from "../index";
import { passTheBatonGame } from "../rules";

const DIR = join(import.meta.dir, "..");
const MAX_LINES = 400;
const LOG_CALL = ["console", "log"].join(".");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });

describe("game module", () => {
  test("exports the module by name and by default", () => {
    expect(passTheBatonDefault).toBe(passTheBaton);
    expect(passTheBaton.definition).toBe(passTheBatonGame);
    expect(engineId(passTheBaton.definition)).toBe("pass-the-baton@1");
    expect(createRegistry([passTheBaton.definition]).size).toBe(1);
  });

  test("has English meta with at most three lines of rules", () => {
    expect(passTheBaton.meta.title).toBe("Pass the Baton");
    expect(passTheBaton.meta.tagline.length).toBeGreaterThan(10);
    expect(passTheBaton.meta.howToPlay.length).toBeGreaterThan(0);
    expect(passTheBaton.meta.howToPlay.length).toBeLessThanOrEqual(3);
  });

  test("creates a renderer and attaches input", () => {
    expect(typeof passTheBaton.createRenderer().draw).toBe("function");
    expect(typeof passTheBaton.attachInput).toBe("function");
  });
});

describe("source hygiene", () => {
  const files = sourceFiles(DIR);

  test("the rules files hold no forbidden token", () => {
    const rules = files.filter((f) => /\/rules[^/]*\.ts$/.test(f));
    expect(rules.length).toBeGreaterThanOrEqual(3);
    const findings = rules.flatMap((f) => findForbidden(readFileSync(f, "utf8")).map((x) => `${f}:${x.line} ${x.token}`));
    expect(findings).toEqual([]);
  });

  test("every source file stays under 400 lines and never logs to the console", () => {
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect({ file, lines: text.split("\n").length < MAX_LINES }).toEqual({ file, lines: true });
      expect({ file, log: text.includes(LOG_CALL) }).toEqual({ file, log: false });
    }
  });
});
