import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRegistry, type GameModule } from "@baton/engine";
import { findForbidden } from "../../../engine/src/testing/forbidden";
import stackRankingDefault, { stackRanking } from "./index";
import { stackRankingGame } from "./rules";

const RULE_FILES = ["rules.ts", "rules-board.ts", "rules-pieces.ts"];
const SOURCE_FILES = [...RULE_FILES, "render.ts", "render-pieces.ts", "input.ts", "bot.ts", "index.ts"];
const MAX_LINES = 400;

describe("game module", () => {
  test("exports the same module by name and by default", () => {
    expect(stackRankingDefault).toBe(stackRanking);
    expect(stackRanking.definition).toBe(stackRankingGame);
  });

  test("describes the game in English in three lines at most", () => {
    const { meta } = stackRanking;
    expect(meta.title).toBe("Stack Ranking");
    expect(meta.tagline.length).toBeGreaterThan(10);
    expect(meta.howToPlay.length).toBeGreaterThanOrEqual(1);
    expect(meta.howToPlay.length).toBeLessThanOrEqual(3);
  });

  test("fits the shared registry like the other games", () => {
    const asShared: GameModule<unknown> = stackRanking;
    expect(createRegistry([asShared.definition]).get("stack-ranking")).toBe(stackRankingGame);
  });

  test("creates a renderer and an input binding", () => {
    expect(typeof stackRanking.createRenderer().draw).toBe("function");
    expect(typeof stackRanking.attachInput).toBe("function");
  });
});

describe("source hygiene", () => {
  test("rule files hold no forbidden token", () => {
    const findings = RULE_FILES.flatMap((file) =>
      findForbidden(readFileSync(join(import.meta.dir, file), "utf8")).map((f) => `${file}:${f.line} ${f.token}`),
    );
    expect(findings).toEqual([]);
  });

  test("every source file stays under 400 lines and logs nothing", () => {
    for (const file of SOURCE_FILES) {
      const text = readFileSync(join(import.meta.dir, file), "utf8");
      expect(text.split("\n").length).toBeLessThan(MAX_LINES);
      expect(text.includes("console.")).toBe(false);
      expect(/:\s*any\b|<any>|\bas any\b/.test(text)).toBe(false);
    }
  });
});
