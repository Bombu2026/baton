import { describe, expect, test } from "bun:test";
import { collectFeedback, planFeedback, type Feedback, type FeedbackDetector } from "../src/host/juice/feedback";
import { BATON_PALETTE } from "../src/host/juice/palette";

interface Counter {
  readonly n: number;
}

const detect: FeedbackDetector<Counter> = (previous, next) =>
  next.n > previous.n ? [{ type: "score", value: next.n - previous.n, x: 0, y: 0 }] : [];

const plan = (fb: Feedback) => planFeedback(fb, BATON_PALETTE);

describe("collectFeedback", () => {
  test("compares each pair of successive states, in order", () => {
    const found = collectFeedback(detect, { n: 0 }, [{ n: 1 }, { n: 1 }, { n: 3 }]);
    expect(found.map((f) => (f.type === "score" ? f.value : -1))).toEqual([1, 2]);
  });

  test("returns nothing without new states or without a detector", () => {
    expect(collectFeedback(detect, { n: 0 }, [])).toEqual([]);
    expect(collectFeedback(undefined, { n: 0 }, [{ n: 4 }])).toEqual([]);
  });
});

describe("planFeedback", () => {
  test("a perfect score fires every channel", () => {
    const p = plan({ type: "score", tier: "perfect", value: 15, x: 100, y: 200 });
    expect(p.sound?.name).toBe("perfect");
    expect(p.haptic).toBe("perfect");
    expect(p.flash).not.toBeNull();
    expect(p.zoom).toBeGreaterThan(0);
    expect(p.shake).toBeGreaterThan(0);
    expect(p.bursts.map((b) => b.kind)).toContain("confetti");
    expect(p.texts.map((t) => t.text)).toEqual(expect.arrayContaining(["+15", "PERFECT"]));
    expect(p.ring).not.toBeNull();
    expect([p.x, p.y]).toEqual([100, 200]);
  });

  test("payoff grows with the tier", () => {
    const good = plan({ type: "score", value: 10, x: 0, y: 0 });
    const great = plan({ type: "score", tier: "great", value: 12, x: 0, y: 0 });
    const perfect = plan({ type: "score", tier: "perfect", value: 15, x: 0, y: 0 });
    expect(good.sound?.name).toBe("good");
    expect(great.sound?.name).toBe("great");
    expect(good.flash).toBeNull();
    expect(good.texts.map((t) => t.text)).toEqual(["+10"]);
    const particles = (p: typeof good): number => p.bursts.reduce((sum, b) => sum + b.count, 0);
    expect(particles(good)).toBeLessThan(particles(great));
    expect(particles(great)).toBeLessThan(particles(perfect));
    expect(good.shake).toBeLessThanOrEqual(great.shake);
    expect(great.shake).toBeLessThan(perfect.shake);
  });

  test("a custom label replaces the tier word and a zero score shows no number", () => {
    const p = plan({ type: "score", tier: "perfect", value: 0, label: "CENTERED", x: 0, y: 0 });
    expect(p.texts.map((t) => t.text)).toEqual(["CENTERED"]);
    const negative = plan({ type: "score", value: -5, x: 0, y: 0 });
    expect(negative.texts.map((t) => t.text)).toEqual(["-5"]);
  });

  test("a hit shakes in proportion to its strength", () => {
    const soft = plan({ type: "hit", strength: 0.2, x: 0, y: 0 });
    const hard = plan({ type: "hit", strength: 1, x: 0, y: 0 });
    expect(hard.shake).toBeGreaterThan(soft.shake);
    expect(hard.zoom).toBeGreaterThan(0);
    expect(hard.sound?.name).toBe("hit");
    expect(plan({ type: "hit", strength: 99, x: 0, y: 0 }).shake).toBe(hard.shake);
  });

  test("a miss is dull: dust, a short shake, no confetti", () => {
    const p = plan({ type: "miss", x: 10, y: 10 });
    expect(p.sound?.name).toBe("miss");
    expect(p.haptic).toBe("miss");
    expect(p.texts.map((t) => t.text)).toEqual(["MISS"]);
    expect(p.bursts.map((b) => b.kind)).not.toContain("confetti");
    expect(p.shake).toBeGreaterThan(0);
  });

  test("a combo raises the pitch with the count and shows a banner from two", () => {
    const one = plan({ type: "combo", count: 1, x: 0, y: 0 });
    const five = plan({ type: "combo", count: 5, x: 0, y: 0 });
    expect(one.banner).toBeNull();
    expect(five.banner?.text).toBe("COMBO x5");
    expect(five.sound).toEqual({ name: "combo", pitch: 1, step: 5 });
  });

  test("the end of a game is a victory or a defeat", () => {
    const won = plan({ type: "gameover", won: true, x: 180, y: 320 });
    const lost = plan({ type: "gameover", x: 180, y: 320 });
    expect(won.sound?.name).toBe("victory");
    expect(won.bursts.map((b) => b.kind)).toContain("confetti");
    expect(lost.sound?.name).toBe("end");
    expect(lost.shake).toBeGreaterThan(won.shake);
  });

  test("a tap answers with a small ring, a click and a light buzz", () => {
    const p = plan({ type: "tap", x: 50, y: 60 });
    expect(p.sound?.name).toBe("tap");
    expect(p.haptic).toBe("tap");
    expect(p.ring?.radius).toBeLessThan(40);
    expect(p.texts).toEqual([]);
    expect(p.flash).toBeNull();
  });

  test("non-finite coordinates fall back to the centre of the screen", () => {
    const p = plan({ type: "hit", x: Number.NaN, y: Number.POSITIVE_INFINITY });
    expect([p.x, p.y]).toEqual([180, 320]);
  });
});
