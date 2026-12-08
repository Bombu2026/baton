import { describe, expect, test } from "bun:test";
import helicopterMoneyDefault, { helicopterMoney } from "./index";
import { attachHeliInput } from "./input";
import { helicopterMoneyGame } from "./rules";

describe("game module", () => {
  test("exports the same module by name and by default", () => {
    expect(helicopterMoneyDefault).toBe(helicopterMoney);
    expect(helicopterMoney.definition).toBe(helicopterMoneyGame);
    expect(helicopterMoney.attachInput).toBe(attachHeliInput);
    expect(typeof helicopterMoney.createRenderer().draw).toBe("function");
  });

  test("meta is in English, with three short lines of rules at most", () => {
    const { meta } = helicopterMoney;
    expect(meta.title).toBe("Helicopter Money");
    expect(meta.tagline.length).toBeGreaterThan(10);
    expect(meta.howToPlay.length).toBeGreaterThan(0);
    expect(meta.howToPlay.length).toBeLessThanOrEqual(3);
    for (const line of meta.howToPlay) expect(line.length).toBeLessThanOrEqual(70);
  });
});
