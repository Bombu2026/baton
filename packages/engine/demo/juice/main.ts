// Juice kit showcase. Live mode runs on requestAnimationFrame; `?effect=<name>&t=<ms>` freezes the
// page `t` ms after the effect, with seeded randomness, for screenshots. `&reduced=1` forces
// reduced motion.
import {
  BATON_PALETTE,
  createJuice,
  createTrail,
  ease,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  prefersReducedMotion,
  sharedAudioBus,
  sharedHaptics,
  SPRING,
  squashStretch,
  stepSpring,
  velocityStretch,
  type EaseName,
  type Juice,
  type SpringState,
  type Trail,
} from "../../src/index";

interface Demo {
  juice: Juice<null>;
  trail: Trail;
  score: number;
  combo: number;
  spring: SpringState;
  speedUntil: number;
}

interface Action {
  readonly group: string;
  readonly label: string;
  readonly run: (demo: Demo) => void;
}

const P = BATON_PALETTE;
const COIN = { x: 180, y: 300 } as const;
const STEP_MS = 1000 / 60;
const PREROLL_MS = 400;
const params = new URLSearchParams(location.search);
const frozen = params.has("effect");

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const score = (demo: Demo, tier: "good" | "great" | "perfect", value: number): void => {
  demo.score += value;
  demo.juice.trigger({ type: "score", tier, value, ...COIN });
};

const ACTIONS: Record<string, Action> = {
  tap: { group: "Feedback", label: "Tap", run: (d) => d.juice.trigger({ type: "tap", x: 110, y: 430 }) },
  good: { group: "Feedback", label: "Good +10", run: (d) => score(d, "good", 10) },
  great: { group: "Feedback", label: "Great +12", run: (d) => score(d, "great", 12) },
  perfect: { group: "Feedback", label: "Perfect +15", run: (d) => score(d, "perfect", 15) },
  hit: { group: "Feedback", label: "Hit", run: (d) => d.juice.trigger({ type: "hit", strength: 1, ...COIN }) },
  miss: { group: "Feedback", label: "Miss", run: (d) => d.juice.trigger({ type: "miss", ...COIN }) },
  combo: { group: "Feedback", label: "Combo +1", run: (d) => d.juice.trigger({ type: "combo", count: (d.combo = Math.max(2, d.combo + 1)), ...COIN }) },
  gameover: { group: "Feedback", label: "Game over", run: (d) => d.juice.trigger({ type: "gameover", ...COIN }) },
  victory: { group: "Feedback", label: "Victory", run: (d) => d.juice.trigger({ type: "gameover", won: true, x: 180, y: 520 }) },
  countdown: { group: "Sequences", label: "3, 2, 1, GO", run: (d) => d.juice.countdown() },
  banner: { group: "Sequences", label: "Streak banner", run: (d) => d.juice.banner("COMBO x7") },
  "transition-out": { group: "Sequences", label: "Exit", run: (d) => d.juice.transition("out") },
  "transition-in": { group: "Sequences", label: "Entry", run: (d) => d.juice.transition("in") },
  end: { group: "Sequences", label: "End screen", run: (d) => d.juice.endScreen({ title: "TIME UP", score: Math.max(d.score, 1240), subtitle: "12 passes, 4 centered" }) },
  sparks: { group: "Effects", label: "Sparks", run: (d) => d.juice.particles.emit({ kind: "spark", ...COIN, count: 40 }) },
  confetti: { group: "Effects", label: "Confetti", run: (d) => d.juice.particles.emit({ kind: "confetti", x: 180, y: 600, count: 90, spread: 1.1, speed: 820, colors: P.confetti }) },
  dust: { group: "Effects", label: "Dust", run: (d) => d.juice.particles.emit({ kind: "dust", x: 180, y: 560, count: 16, angle: -Math.PI / 2, spread: Math.PI }) },
  bills: { group: "Effects", label: "Bills", run: (d) => d.juice.particles.emit({ kind: "bill", x: 180, y: 90, count: 34, angle: Math.PI / 2, spread: 2.6, speed: 200, gravity: 110 }) },
  ring: { group: "Effects", label: "Impact ring", run: (d) => d.juice.rings.spawn(COIN.x, COIN.y, { radius: 130, color: P.perfect, durationMs: 520, width: 10 }) },
  shake: { group: "Effects", label: "Shake", run: (d) => d.juice.camera.addTrauma(0.75) },
  zoom: { group: "Effects", label: "Impact zoom", run: (d) => d.juice.camera.punch(0.12, COIN.x, COIN.y, 70, 320) },
  flash: { group: "Effects", label: "Flash", run: (d) => d.juice.flash.trigger("#ffffff", 0.6) },
  text: {
    group: "Effects",
    label: "Floating text",
    run: (d) => {
      d.juice.texts.spawn("+15", COIN.x, COIN.y - 30, { color: P.perfect, size: 36 });
      d.juice.texts.spawn("CENTERED", COIN.x, COIN.y - 70, { color: P.great, size: 24, durationMs: 1000 });
    },
  },
  speed: { group: "Effects", label: "Speed lines", run: (d) => (d.speedUntil = d.juice.timeMs + 1400) },
  spring: { group: "Motion", label: "Spring squash", run: (d) => (d.spring = { value: d.spring.value, velocity: d.spring.velocity - 9 }) },
};

function createDemo(reduced: boolean, random: () => number): Demo {
  const quiet = frozen ? { sound: null, haptics: null } : {};
  return {
    juice: createJuice<null>({ reducedMotion: reduced, random, ...quiet }),
    trail: createTrail(28, 260),
    score: 0,
    combo: 0,
    spring: { value: 0, velocity: 0 },
    speedUntil: 0,
  };
}

const orbAt = (ms: number): { x: number; y: number } => ({
  x: 180 + 120 * Math.sin(ms * 0.0017),
  y: 480 + 70 * Math.sin(ms * 0.0029),
});

function step(demo: Demo, dt: number): void {
  demo.juice.advance(dt);
  demo.spring = stepSpring(demo.spring, 0, SPRING.wobbly, dt);
  const t = demo.juice.timeMs;
  const orb = orbAt(t);
  demo.trail.push(orb.x, orb.y, t);
  const left = demo.speedUntil - t;
  if (left > 0) demo.juice.speed(Math.min(1, left / 600));
}

function drawBackdrop(ctx: CanvasRenderingContext2D): void {
  const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
  sky.addColorStop(0, P.panel);
  sky.addColorStop(1, P.overlay);
  ctx.fillStyle = sky;
  ctx.fillRect(-40, -40, LOGICAL_WIDTH + 80, LOGICAL_HEIGHT + 80);
  ctx.strokeStyle = "rgba(138, 240, 180, 0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= LOGICAL_WIDTH; x += 40) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, LOGICAL_HEIGHT);
  }
  for (let y = 0; y <= LOGICAL_HEIGHT; y += 40) {
    ctx.moveTo(0, y);
    ctx.lineTo(LOGICAL_WIDTH, y);
  }
  ctx.stroke();
}

function drawCoin(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = "#b8893a";
  ctx.beginPath();
  ctx.arc(COIN.x, COIN.y + 4, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = P.perfect;
  ctx.beginPath();
  ctx.arc(COIN.x, COIN.y, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = P.outline;
  ctx.font = "900 36px Manrope, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("B", COIN.x, COIN.y + 2);
}

function drawOrb(ctx: CanvasRenderingContext2D, demo: Demo): void {
  const t = demo.juice.timeMs;
  demo.trail.draw(ctx, t, { color: P.great, width: 18 });
  const now = orbAt(t);
  const before = orbAt(t - STEP_MS);
  const stretch = velocityStretch((now.x - before.x) * 60, (now.y - before.y) * 60, 0.0012, 0.35);
  const squash = squashStretch(demo.spring.value);
  ctx.save();
  ctx.translate(now.x, now.y);
  ctx.scale(squash.sx, squash.sy);
  ctx.rotate(stretch.angle);
  ctx.scale(stretch.sx, stretch.sy);
  ctx.fillStyle = P.great;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = P.text;
  ctx.beginPath();
  ctx.arc(5, -5, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHud(ctx: CanvasRenderingContext2D, demo: Demo): void {
  ctx.fillStyle = "rgba(10, 28, 21, 0.85)";
  ctx.fillRect(0, 0, LOGICAL_WIDTH, 64);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = P.good;
  ctx.font = "700 12px 'DM Sans', system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("SCORE", 16, 24);
  ctx.textAlign = "right";
  ctx.fillText("COMBO", LOGICAL_WIDTH - 16, 24);
  ctx.fillStyle = P.text;
  ctx.font = "800 24px Manrope, system-ui, sans-serif";
  ctx.fillText(`x${demo.combo}`, LOGICAL_WIDTH - 16, 52);
  ctx.textAlign = "left";
  ctx.fillText(String(demo.score), 16, 52);
}

function paint(canvas: HTMLCanvasElement, demo: Demo): void {
  const ctx = canvas.getContext("2d");
  if (ctx === null) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = LOGICAL_WIDTH * ratio;
  canvas.height = LOGICAL_HEIGHT * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  demo.juice.render(
    ctx,
    () => {
      drawBackdrop(ctx);
      drawCoin(ctx);
      drawOrb(ctx, demo);
    },
    () => drawHud(ctx, demo),
  );
}

const CURVES: readonly EaseName[] = ["outCubic", "outBack", "outElastic", "outBounce", "inOutSine", "inExpo"];

function paintCurves(canvas: HTMLCanvasElement, timeMs: number): void {
  const ctx = canvas.getContext("2d");
  if (ctx === null) return;
  const ratio = window.devicePixelRatio || 1;
  const w = 360;
  const h = 170;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const p = (timeMs % 1600) / 1200;
  CURVES.forEach((name, i) => {
    const ox = 8 + (i % 3) * 118;
    const oy = 10 + Math.floor(i / 3) * 82;
    ctx.strokeStyle = "rgba(237, 244, 235, 0.18)";
    ctx.strokeRect(ox, oy, 108, 62);
    ctx.strokeStyle = P.great;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k <= 40; k++) {
      const x = ox + (k / 40) * 108;
      const y = oy + 52 - ease[name](k / 40) * 42;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = P.perfect;
    ctx.beginPath();
    ctx.arc(ox + Math.min(1, p) * 108, oy + 52 - ease[name](p) * 42, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.ring;
    ctx.font = "600 11px 'DM Sans', system-ui, sans-serif";
    ctx.fillText(name, ox + 4, oy + 74);
  });
}

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`demo: missing #${id}`);
  return found as T;
}

function buildButtons(container: HTMLElement, onPick: (name: string) => void): void {
  const groups = new Map<string, HTMLElement>();
  for (const [name, action] of Object.entries(ACTIONS)) {
    let group = groups.get(action.group);
    if (group === undefined) {
      const section = document.createElement("section");
      const title = document.createElement("h2");
      title.textContent = action.group;
      group = document.createElement("div");
      group.className = "buttons";
      section.append(title, group);
      container.append(section);
      groups.set(action.group, group);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = action.label;
    button.dataset.effect = name;
    button.addEventListener("click", () => onPick(name));
    group.append(button);
  }
}

function freeze(stage: HTMLCanvasElement, curves: HTMLCanvasElement): void {
  const name = params.get("effect") ?? "";
  const at = Number(params.get("t") ?? "0");
  const demo = createDemo(params.get("reduced") === "1", seeded(Number(params.get("seed") ?? "7")));
  for (let t = 0; t < PREROLL_MS; t += STEP_MS) step(demo, STEP_MS);
  demo.score = 1200;
  demo.combo = 6;
  ACTIONS[name]?.run(demo);
  for (let t = 0; t + STEP_MS <= at; t += STEP_MS) step(demo, STEP_MS);
  const rest = at % STEP_MS;
  if (rest > 0) step(demo, rest);
  paint(stage, demo);
  paintCurves(curves, at);
  element<HTMLElement>("status").textContent = `frozen: ${name || "none"} at ${at} ms`;
  document.body.dataset.ready = "1";
}

function live(stage: HTMLCanvasElement, curves: HTMLCanvasElement): void {
  const audio = sharedAudioBus();
  const haptics = sharedHaptics();
  const reducedBox = element<HTMLInputElement>("reduced");
  reducedBox.checked = prefersReducedMotion();
  let demo = createDemo(reducedBox.checked, Math.random);
  reducedBox.addEventListener("change", () => (demo = createDemo(reducedBox.checked, Math.random)));
  buildButtons(element("controls"), (name) => {
    audio.unlock();
    ACTIONS[name]?.run(demo);
  });
  stage.addEventListener("pointerdown", (event) => {
    audio.unlock();
    const rect = stage.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;
    demo.juice.trigger({ type: "tap", x, y });
    demo.spring = { value: demo.spring.value, velocity: demo.spring.velocity - 6 };
  });
  const mute = element<HTMLInputElement>("mute");
  const volume = element<HTMLInputElement>("volume");
  const buzz = element<HTMLInputElement>("haptics");
  mute.checked = audio.muted;
  volume.value = String(Math.round(audio.volume * 100));
  buzz.checked = haptics.enabled;
  mute.addEventListener("change", () => audio.setMuted(mute.checked));
  volume.addEventListener("input", () => audio.setVolume(Number(volume.value) / 100));
  buzz.addEventListener("change", () => haptics.setEnabled(buzz.checked));
  const status = element<HTMLElement>("status");
  let last = performance.now();
  const frame = (now: number): void => {
    step(demo, Math.min(100, now - last));
    last = now;
    paint(stage, demo);
    paintCurves(curves, now);
    status.textContent = `audio: ${audio.status}${audio.muted ? " (muted)" : ""} · haptics: ${haptics.supported ? (haptics.enabled ? "on" : "off") : "unsupported"} · reduced motion: ${demo.juice.reducedMotion ? "yes" : "no"}`;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const stage = element<HTMLCanvasElement>("stage");
const curves = element<HTMLCanvasElement>("curves");
if (frozen) {
  buildButtons(element("controls"), () => {});
  freeze(stage, curves);
} else live(stage, curves);
