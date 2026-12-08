import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import * as browser from "../src/index";
import * as cli from "../src/cli";

const SRC = resolve(import.meta.dir, "../src");
const IMPORT = /(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const NODE_BUILTINS = new Set(["fs", "path", "os", "child_process", "process", "url", "crypto", "module"]);

// Every module the entry reaches through relative imports, with the bare specifiers it names.
function reach(entry: string): { readonly files: ReadonlySet<string>; readonly specifiers: ReadonlySet<string> } {
  const files = new Set<string>();
  const specifiers = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    for (const match of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const specifier = match[1] ?? match[2]!;
      if (specifier.startsWith(".")) pending.push(join(dirname(file), specifier.endsWith(".ts") ? specifier : `${specifier}.ts`));
      else specifiers.add(specifier);
    }
  }
  return { files, specifiers };
}

describe("package entries", () => {
  test("the browser entry reaches no Node built-in and not the CLI", () => {
    const { files, specifiers } = reach(join(SRC, "index.ts"));
    const node = [...specifiers].filter((s) => s.startsWith("node:") || NODE_BUILTINS.has(s));
    expect(node).toEqual([]);
    expect([...files].map((f) => f.slice(SRC.length + 1)).sort()).not.toContain("cli-core.ts");
  });

  test("the browser entry exports the ranking and the store, the CLI entry the command line", () => {
    expect(typeof browser.rankDay).toBe("function");
    expect(typeof browser.rankPractice).toBe("function");
    expect(typeof browser.MemoryStore).toBe("function");
    expect("executeCli" in browser).toBe(false);
    expect(typeof cli.executeCli).toBe("function");
    expect(typeof cli.main).toBe("function");
  });

  test("the reader finds the CLI's Node imports, so a pass above means something", () => {
    const { specifiers } = reach(join(SRC, "cli.ts"));
    expect([...specifiers]).toContain("node:fs");
  });
});
