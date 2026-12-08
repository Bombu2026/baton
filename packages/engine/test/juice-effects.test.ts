import { describe, expect, test } from "bun:test";
import { createParticles, PARTICLE_KINDS } from "../src/host/juice/particles";
import { createRings } from "../src/host/juice/rings";
import { createFloatingTexts, floatingTextPose } from "../src/host/juice/texts";
import { createTrail } from "../src/host/juice/trail";
import { coverScale, createCamera, decayTrauma, shakeAmount, zoomEnvelope } from "../src/host/juice/camera";
import { createFlash, drawSpeedLines, flashAlpha } from "../src/host/juice/screen";
import { fakeContext, seededRandom } from "./juice-fakes";

const W = 360;
const H = 640;

describe("particle pool", () => {
  test("never grows past its capacity and recycles slots once full", () => {
    const pool = createParticles(16, seededRandom(1));
    pool.emit({ kind: "spark", x: 10, y: 10, count: 10 });
    expect(pool.alive).toBe(10);
    pool.emit({ kind: "confetti", x: 10, y: 10, count: 10 });
    expect(pool.alive).toBe(16);
    expect(pool.capacity).toBe(16);
    for (let i = 0; i < 10_000; i++) pool.emit({ kind: "dust", x: i % W, y: 0, count: 3 });
    expect(pool.alive).toBe(16);
  });

  test("particles die at the end of their life", () => {
    const pool = createParticles(32, seededRandom(2));
    pool.emit({ kind: "spark", x: 0, y: 0, count: 5, lifeMs: 100, lifeJitter: 0 });
    pool.update(50);
    expect(pool.alive).toBe(5);
    pool.update(60);
    expect(pool.alive).toBe(0);
  });

  test("gravity pulls a particle down and drag slows it", () => {
    const pool = createParticles(4, seededRandom(3));
    pool.emit({ kind: "spark", x: 100, y: 100, count: 1, speed: 0, speedJitter: 0, gravity: 1000, drag: 0, lifeMs: 1000 });
    pool.update(100);
    const fallen = pool.inspect(0);
    expect(fallen?.y).toBeGreaterThan(100);
    expect(fallen?.vy).toBeCloseTo(100, 6);
    pool.clear();
    pool.emit({ kind: "spark", x: 0, y: 0, count: 1, speed: 500, speedJitter: 0, angle: 0, spread: 0, gravity: 0, drag: 5, lifeMs: 1000 });
    pool.update(100);
    expect(pool.inspect(0)?.vx).toBeLessThan(500);
    expect(pool.inspect(0)?.vx).toBeGreaterThan(0);
    expect(pool.inspect(5)).toBeNull();
  });

  test("ignores nonsense counts and positions", () => {
    const pool = createParticles(8, seededRandom(4));
    pool.emit({ kind: "spark", x: 0, y: 0, count: Number.NaN });
    pool.emit({ kind: "spark", x: 0, y: 0, count: -3 });
    pool.emit({ kind: "spark", x: Number.NaN, y: 0, count: 3 });
    expect(pool.alive).toBe(0);
    pool.emit({ kind: "spark", x: 0, y: 0, count: 2.9 });
    expect(pool.alive).toBe(2);
    pool.update(Number.NaN);
    pool.update(-50);
    expect(pool.alive).toBe(2);
  });

  test("draws every kind and leaves the canvas state balanced", () => {
    for (const kind of PARTICLE_KINDS) {
      const pool = createParticles(32, seededRandom(5));
      const fake = fakeContext();
      pool.draw(fake.ctx);
      expect(fake.calls.length).toBe(0);
      pool.emit({ kind, x: 180, y: 320, count: 6, colors: ["#ff0000", "#00ff00"] });
      pool.update(16);
      pool.draw(fake.ctx);
      expect(fake.calls.length).toBeGreaterThan(6);
      expect(fake.depth()).toBe(0);
    }
  });

  test("updates 10k emissions quickly", () => {
    const pool = createParticles(512, seededRandom(6));
    const start = performance.now();
    for (let frame = 0; frame < 600; frame++) {
      pool.emit({ kind: "spark", x: 180, y: 320, count: 20 });
      pool.update(1000 / 60);
    }
    expect(performance.now() - start).toBeLessThan(500);
    expect(pool.alive).toBeLessThanOrEqual(512);
  });
});

describe("impact rings", () => {
  test("expand, fade and disappear", () => {
    const rings = createRings(2);
    rings.spawn(100, 100, { radius: 40, durationMs: 200 });
    rings.spawn(100, 100, { radius: 40, durationMs: 200 });
    rings.spawn(100, 100, { radius: 40, durationMs: 200 });
    expect(rings.alive).toBe(2);
    const fake = fakeContext();
    rings.update(100);
    rings.draw(fake.ctx);
    expect(fake.count("arc")).toBe(2);
    expect(fake.depth()).toBe(0);
    rings.update(150);
    expect(rings.alive).toBe(0);
    rings.spawn(Number.NaN, 0, {});
    expect(rings.alive).toBe(0);
  });
});

describe("floating texts", () => {
  test("pop with an overshoot, rise, then fade out", () => {
    const start = floatingTextPose(0, 800);
    const pop = floatingTextPose(80, 800);
    const settled = floatingTextPose(320, 800);
    const end = floatingTextPose(800, 800);
    expect(start.scale).toBeLessThan(1);
    expect(pop.scale).toBeGreaterThan(1.05);
    expect(settled.scale).toBeCloseTo(1, 2);
    expect(settled.alpha).toBe(1);
    expect(end.alpha).toBe(0);
    expect(end.rise).toBeGreaterThan(settled.rise);
  });

  test("draws the label with an outline and expires", () => {
    const texts = createFloatingTexts(4, "sans-serif");
    texts.spawn("+15", 100, 200, { color: "#fff", size: 28, durationMs: 300 });
    const fake = fakeContext();
    texts.update(100);
    texts.draw(fake.ctx);
    expect(fake.texts()).toEqual(["+15"]);
    expect(fake.count("strokeText")).toBe(1);
    expect(fake.depth()).toBe(0);
    texts.update(300);
    expect(texts.alive).toBe(0);
    texts.spawn("", 0, 0, {});
    expect(texts.alive).toBe(0);
  });

  test("a delayed text waits before it pops in", () => {
    const texts = createFloatingTexts(4, "sans-serif");
    texts.spawn("PERFECT", 0, 0, { delayMs: 70, durationMs: 300 });
    texts.update(40);
    const early = fakeContext();
    texts.draw(early.ctx);
    expect(early.texts()).toEqual([]);
    texts.update(40);
    const late = fakeContext();
    texts.draw(late.ctx);
    expect(late.texts()).toEqual(["PERFECT"]);
    texts.update(300);
    expect(texts.alive).toBe(0);
  });
});

describe("trail", () => {
  test("keeps the most recent points and drops the old ones", () => {
    const trail = createTrail(4, 200);
    for (let i = 0; i < 10; i++) trail.push(i * 10, 0, i * 16);
    expect(trail.length).toBe(4);
    const fake = fakeContext();
    trail.draw(fake.ctx, 150, { color: "#fff", width: 8 });
    expect(fake.count("lineTo")).toBe(3);
    const stale = fakeContext();
    trail.draw(stale.ctx, 10_000, { color: "#fff", width: 8 });
    expect(stale.count("lineTo")).toBe(0);
    trail.clear();
    expect(trail.length).toBe(0);
  });
});

function covered(ox: number, oy: number, angle: number, scale: number): boolean {
  const corners: readonly (readonly [number, number])[] = [[0, 0], [W, 0], [0, H], [W, H]];
  return corners.every(([x, y]) => {
    const u = x - W / 2 - ox;
    const v = y - H / 2 - oy;
    const sx = (u * Math.cos(angle) + v * Math.sin(angle)) / scale + W / 2;
    const sy = (-u * Math.sin(angle) + v * Math.cos(angle)) / scale + H / 2;
    return sx >= -1e-6 && sx <= W + 1e-6 && sy >= -1e-6 && sy <= H + 1e-6;
  });
}

describe("camera", () => {
  test("trauma decays linearly and shake grows with its square", () => {
    expect(shakeAmount(0.5)).toBe(0.25);
    expect(shakeAmount(3)).toBe(1);
    expect(decayTrauma(1, 500, 1.6)).toBeCloseTo(0.2, 9);
    expect(decayTrauma(0.1, 500, 1.6)).toBe(0);
  });

  test("keeps the offset within bounds, and within a quarter under reduced motion", () => {
    const full = createCamera({ random: seededRandom(7), maxOffset: 12, maxAngle: 0.04 });
    const calm = createCamera({ random: seededRandom(7), maxOffset: 12, maxAngle: 0.04, reducedMotion: true });
    let peak = 0;
    for (let i = 0; i < 200; i++) {
      full.addTrauma(5);
      calm.addTrauma(5);
      full.update(16, i * 16);
      calm.update(16, i * 16);
      expect(full.trauma).toBeLessThanOrEqual(1);
      expect(Math.abs(full.offsetX)).toBeLessThanOrEqual(12);
      expect(Math.abs(full.angle)).toBeLessThanOrEqual(0.04);
      expect(Math.abs(calm.offsetX)).toBeLessThanOrEqual(3);
      expect(calm.angle).toBe(0);
      peak = Math.max(peak, Math.abs(full.offsetX));
    }
    expect(peak).toBeGreaterThan(3);
  });

  test("holds an impact zoom, then eases back to 1", () => {
    expect(zoomEnvelope(0, 60, 300)).toBe(1);
    expect(zoomEnvelope(60, 60, 300)).toBe(1);
    expect(zoomEnvelope(200, 60, 300)).toBeLessThan(1);
    expect(zoomEnvelope(360, 60, 300)).toBe(0);
    const camera = createCamera({ random: seededRandom(8) });
    camera.punch(0.1, 100, 100);
    camera.update(16, 16);
    expect(camera.zoom).toBeCloseTo(1.1, 9);
    camera.update(1000, 1016);
    expect(camera.zoom).toBe(1);
  });

  test("scales up just enough that a shaken frame never shows its edges", () => {
    expect(coverScale(0, 0, 0, W, H)).toBe(1);
    const random = seededRandom(9);
    for (let i = 0; i < 500; i++) {
      const ox = (random() * 2 - 1) * 16;
      const oy = (random() * 2 - 1) * 16;
      const angle = (random() * 2 - 1) * 0.06;
      expect(covered(ox, oy, angle, coverScale(ox, oy, angle, W, H))).toBe(true);
    }
  });

  test("touches the canvas transform only when it moves", () => {
    const camera = createCamera({ random: seededRandom(10) });
    const still = fakeContext();
    camera.apply(still.ctx);
    expect(still.calls.length).toBe(0);
    camera.addTrauma(1);
    camera.update(16, 16);
    const moving = fakeContext();
    camera.apply(moving.ctx);
    expect(moving.names()).toContain("translate");
    camera.reset();
    expect(camera.trauma).toBe(0);
  });
});

describe("screen flash and speed lines", () => {
  test("a flash fades from its peak to nothing", () => {
    expect(flashAlpha(0.5, 0, 200)).toBe(0.5);
    expect(flashAlpha(0.5, 200, 200)).toBe(0);
    expect(flashAlpha(0.5, 100, 200)).toBeLessThan(0.5);
    const flash = createFlash(false);
    flash.trigger("#fff", 0.6, 200);
    expect(flash.alpha).toBeCloseTo(0.6, 9);
    const fake = fakeContext();
    flash.draw(fake.ctx, W, H);
    expect(fake.count("fillRect")).toBe(1);
    flash.update(250);
    expect(flash.alpha).toBe(0);
    const none = fakeContext();
    flash.draw(none.ctx, W, H);
    expect(none.calls.length).toBe(0);
  });

  test("reduced motion caps the flash", () => {
    const flash = createFlash(true);
    flash.trigger("#fff", 0.9, 200);
    expect(flash.alpha).toBeLessThanOrEqual(0.2);
  });

  test("speed lines draw only when there is speed", () => {
    const random = seededRandom(11);
    const idle = fakeContext();
    drawSpeedLines(idle.ctx, 0, { random });
    expect(idle.calls.length).toBe(0);
    const fast = fakeContext();
    drawSpeedLines(fast.ctx, 1, { random, count: 20 });
    expect(fast.count("lineTo")).toBe(20);
    expect(fast.depth()).toBe(0);
  });
});
