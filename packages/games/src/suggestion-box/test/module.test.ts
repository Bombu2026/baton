import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findForbidden } from "../../../../engine/src/testing/forbidden";
import suggestionBoxDefault, { suggestionBoxModule } from "../index";
import { suggestionBoxGame } from "../rules";

const DIR = join(import.meta.dir, "..");
const RULE_FILES = ["rules.ts", "rules-physics.ts", "rules-score.ts", "rules-content.ts"];
const RENDER_FILES = ["render.ts", "render-baton.ts", "render-box.ts", "render-ceo.ts", "render-hud.ts", "render-room.ts", "render-staff.ts", "render-wind.ts", "view.ts", "feel.ts"];
const SOURCE_FILES = [...RULE_FILES, ...RENDER_FILES, "aim.ts", "bot.ts", "index.ts", "input.ts", "demo/main.ts", "demo/plan.ts", "demo/shoot.ts"];

describe("game module", () => {
  test("exports the same module by name and by default", () => {
    expect(suggestionBoxDefault).toBe(suggestionBoxModule);
    expect(suggestionBoxModule.definition).toBe(suggestionBoxGame);
  });

  test("has English meta with at most three how-to-play lines", () => {
    const { meta } = suggestionBoxModule;
    expect(meta.title).toBe("Suggestion Box");
    expect(meta.tagline.length).toBeGreaterThan(10);
    expect(meta.howToPlay.length).toBeGreaterThanOrEqual(1);
    expect(meta.howToPlay.length).toBeLessThanOrEqual(3);
  });

  test("creates a renderer and attaches input through the module", () => {
    expect(typeof suggestionBoxModule.createRenderer().draw).toBe("function");
    const added: string[] = [];
    const removed: string[] = [];
    const target = {
      style: { touchAction: "" },
      addEventListener: (type: string) => added.push(type),
      removeEventListener: (type: string) => removed.push(type),
    } as unknown as HTMLElement;
    const detach = suggestionBoxModule.attachInput(target, (x, y) => ({ x, y }), () => undefined);
    detach();
    expect(added).toContain("pointerup");
    expect([...removed].sort()).toEqual([...added].sort());
  });
});

describe("source hygiene", () => {
  test("the rule files hold no forbidden token", () => {
    const findings = RULE_FILES.flatMap((file) =>
      findForbidden(readFileSync(join(DIR, file), "utf8")).map((f) => `${file}:${f.line} ${f.token}`),
    );
    expect(findings).toEqual([]);
  });

  test("every source file stays under 400 lines, without console.log or any", () => {
    for (const file of SOURCE_FILES) {
      const source = readFileSync(join(DIR, file), "utf8");
      expect(source.split("\n").length).toBeLessThan(400);
      expect(source).not.toMatch(/console\.log/);
      expect(source).not.toMatch(/:\s*any\b|as any\b|<any>/);
    }
  });
});
