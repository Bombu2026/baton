import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { findForbidden, stripCommentsAndStrings } from "../src/testing/forbidden";

const ROOT = resolve(import.meta.dir, "../../..");

function filesMatching(pattern: string): string[] {
  return [...new Bun.Glob(pattern).scanSync({ cwd: ROOT, onlyFiles: true })].sort();
}

describe("forbidden-token scanner", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["const r = Math.random();", "Math.random"],
    ["const t = Date.now();", "Date"],
    ["const d = new Date();", "Date"],
    ["const t = performance.now();", "performance"],
    ["const p = a ** b;", "**"],
    ["x **= 2;", "**"],
    ["const s = Math.sin(a);", "Math.sin"],
    ["const s = Math . atan2(a, b);", "Math.atan2"],
    ["const s = Math.pow(2, 3);", "Math.pow"],
    ["const s = Math.hypot(1, 2);", "Math.hypot"],
    ["const s = Math.log10(5);", "Math.log10"],
    ["const s = Math.cbrt(5);", "Math.cbrt"],
    ["const s = Math.expm1(5);", "Math.expm1"],
    ["const f = Math['sin'];", "Math (indirect access)"],
    ["const { sin } = Math;", "Math (indirect access)"],
    ["const t = `${Math.cos(1)}`;", "Math.cos"],
  ];

  test("flags every forbidden construct", () => {
    for (const [source, token] of cases) {
      expect(findForbidden(source).map((f) => f.token)).toContain(token);
    }
  });

  test("flags all 22 approximated Math functions", () => {
    const names = [
      "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh", "asinh",
      "acosh", "atanh", "exp", "expm1", "log", "log1p", "log2", "log10", "cbrt", "hypot", "pow",
    ];
    expect(names.length).toBe(22);
    for (const name of names) {
      expect(findForbidden(`Math.${name}(1)`).map((f) => f.token)).toEqual([`Math.${name}`]);
    }
  });

  test("allows exact Math functions, look-alike identifiers, comments and strings", () => {
    const clean = [
      "const a = Math.imul(x, y) + Math.floor(z) + Math.abs(w) + Math.sqrt(v);",
      "const updatedAt = mandate + MathUtils.x + DateLike;",
      "// Math.random() is banned, Date too",
      "/** performance ** notes */ const x = 1;",
      "const label = \"Date ** Math.sin\";",
      "const other = 'performance';",
    ];
    for (const source of clean) expect(findForbidden(source)).toEqual([]);
  });

  test("reports the line of each finding", () => {
    const findings = findForbidden("const a = 1;\n// Date\nconst b = Date.now();");
    expect(findings).toEqual([{ line: 3, token: "Date" }]);
  });

  test("keeps line breaks when stripping comments and strings", () => {
    expect(stripCommentsAndStrings("a /* x\ny */ 'q\\'z' // c\nb")).toBe("a     \n     '    '     \nb");
  });
});

describe("deterministic sources", () => {
  const core = filesMatching("packages/engine/src/core/**/*.ts");
  const gameRules = filesMatching("packages/games/src/**/rules*.ts");
  const toyRules = ["packages/engine/src/testing/toy-game.ts"];

  test("the engine core is actually scanned", () => {
    expect(core.length).toBeGreaterThanOrEqual(10);
  });

  test("no forbidden token in the core, the game rules or the toy rules", () => {
    const findings = [...core, ...gameRules, ...toyRules].flatMap((file) =>
      findForbidden(readFileSync(join(ROOT, file), "utf8")).map((f) => `${file}:${f.line} ${f.token}`),
    );
    expect(findings).toEqual([]);
  });
});
