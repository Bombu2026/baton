import type { HapticName, HapticSink, Juice, SoundName, SoundSink } from "@baton/engine";
import type { Rod } from "./render-baton";
import { ART, cellX, cellY, FLOOR_Y, GRID_W, GRID_X } from "./render-layout";
import { CARD_DELAY_FULL, CARD_DELAY_TIME, CARD_IN_MS, COUNT_MS, CRASH_MS } from "./render-end";
import { FLASH_MS, type StackView, type ViewEvent } from "./render-track";
import type { StackState } from "./rules";

// Sound, touch, camera and particles for each thing the view reports. Every action gets its
// beats: a click and a bounce for a move, a thud and dust for a landing, a flash, a slam and
// a chord for a filing.
export interface Sinks {
  readonly sound: () => SoundSink | null;
  readonly haptics: () => HapticSink | null;
  /** Ticks the score up on the results card. Off when the page shows the result instead. */
  readonly countUp?: boolean;
}

const DUST = ["#ffffff", "#e8fff1", "#c9f2da"];
const PAPER = ["#ffffff", "#fffdf6", "#ffe27a", "#b9f6d2"];
const SPARK = ["#ffd98a", "#ffffff", "#b1ffce"];
const DRAWER_SLAM_MS = FLASH_MS + 80;
const FILE_SOUNDS: readonly SoundName[] = ["good", "good", "great", "perfect", "perfect"];
const FILE_HAPTICS: readonly HapticName[] = ["success", "success", "success", "perfect", "victory"];

interface Cue {
  readonly at: number;
  readonly run: () => void;
}

const lx = (art: number): number => art / ART;

/** Bottom edges of a piece: one puff of dust under each cell with nothing of its own below. */
function feet(cells: readonly Rod[]): readonly Rod[] {
  const has = new Set(cells.map((c) => `${c.col},${c.row}`));
  return cells.filter((c) => !has.has(`${c.col},${c.row + 1}`));
}

export class Feel {
  private cues: Cue[] = [];

  constructor(
    private readonly juice: Juice<StackState>,
    private readonly sinks: Sinks,
  ) {}

  private sound(name: SoundName, pitch = 1, volume = 1): void {
    this.sinks.sound()?.play(name, { pitch, volume });
  }

  private buzz(name: HapticName, now: number): void {
    this.sinks.haptics()?.play(name, now);
  }

  private later(at: number, run: () => void): void {
    this.cues.push({ at, run });
  }

  /** Fires the cues that are due. */
  tick(now: number): void {
    if (this.cues.length === 0) return;
    const due = this.cues.filter((c) => c.at <= now);
    this.cues = this.cues.filter((c) => c.at > now);
    for (const c of due) c.run();
  }

  react(events: readonly ViewEvent[], view: StackView): void {
    for (const e of events) this.one(e, view);
  }

  private one(e: ViewEvent, view: StackView): void {
    const now = view.now;
    switch (e.type) {
      case "move":
        this.sound("tick", 0.62, 0.55);
        this.buzz("tap", now);
        return;
      case "turn":
        this.sound("tap", 1.3, 0.6);
        this.buzz("tap", now);
        return;
      case "blocked":
        this.sound("tick", 0.32, 0.6);
        this.buzz("light", now);
        return;
      case "land":
        this.land(e.landing.cells, e.landing.distance, e.landing.drop, now);
        return;
      case "clear":
        this.later(e.clear.at, () => this.filed(e.clear.count, e.clear.mask, view.now));
        return;
      case "quarter":
        this.sound("start", 1 + 0.1 * e.quarter, 0.9);
        this.buzz("success", now);
        return;
      case "second":
        if (e.left <= 5) {
          this.sound("countdown", 1 + (5 - e.left) * 0.09, 0.8);
          this.buzz("countdown", now);
        } else this.sound("tick", 1.1, 0.7);
        return;
      case "end":
        this.end(e.kind, e.rows, now);
        return;
    }
  }

  private land(cells: readonly Rod[], distance: number, drop: boolean, now: number): void {
    const p = this.juice.particles;
    const strength = drop ? Math.min(1, 0.35 + distance / 10) : 0.15;
    for (const c of feet(cells)) {
      if (c.row < 0) continue;
      const y = lx(cellY(c.row + 1)) - 2;
      for (const side of [-1, 1]) {
        p.emit({ kind: "dust", x: lx(cellX(c.col + 0.5 + side * 0.42)), y, count: drop ? 3 : 1, colors: DUST, speed: 50 + 70 * strength, angle: -Math.PI / 2 + side * 1.1, spread: 0.9, size: 4.5, lifeMs: 380 });
      }
    }
    if (drop) {
      const mid = cells[Math.floor(cells.length / 2)] ?? cells[0];
      if (mid !== undefined && distance >= 4) p.emit({ kind: "spark", x: lx(cellX(mid.col + 0.5)), y: lx(cellY(mid.row + 1)), count: 6, colors: SPARK, speed: 260, angle: -Math.PI / 2, spread: 2.4, size: 3 });
      this.juice.camera.addTrauma(0.1 + 0.22 * strength);
      if (mid !== undefined) this.juice.camera.punch(0.008 + 0.012 * strength, lx(cellX(mid.col + 0.5)), lx(cellY(mid.row + 1)), 30, 180);
      this.sound("hit", 1.25 - 0.3 * strength, 0.55 + 0.45 * strength);
      this.buzz("hit", now);
    } else {
      this.sound("tick", 0.45, 0.6);
      this.buzz("light", now);
    }
  }

  private filed(count: number, mask: number, now: number): void {
    const p = this.juice.particles;
    this.sound(FILE_SOUNDS[count] ?? "perfect", 1 + 0.04 * count, 0.9);
    this.buzz(FILE_HAPTICS[count] ?? "victory", now);
    this.later(now + DRAWER_SLAM_MS, () => {
      this.sound("hit", 1.7, 0.8);
      this.juice.camera.addTrauma(0.12 + 0.1 * count);
      for (let r = 0; r < 14; r++) {
        if (((mask >> r) & 1) === 0) continue;
        const y = lx(cellY(r + 0.5));
        for (let k = 0; k < 4; k++) {
          const x = lx(GRID_X + (GRID_W * (k + 0.5)) / 4);
          p.emit({ kind: "spark", x, y, count: 3 + count, colors: SPARK, speed: 300 + 60 * count, spread: Math.PI * 2, size: 3.5 });
        }
        p.emit({ kind: "confetti", x: lx(GRID_X + GRID_W), y, count: 4 + 3 * count, colors: PAPER, speed: 380, angle: -0.5, spread: 0.9, size: 8 });
      }
      if (count >= 2) this.juice.camera.punch(0.025 * count, lx(GRID_X + GRID_W / 2), lx(cellY(7)), 60, 300);
      if (count >= 3) this.juice.flash.trigger("#fff6d8", 0.22 + 0.06 * count);
      if (count >= 4) p.emit({ kind: "bill", x: lx(GRID_X + GRID_W / 2), y: -10, count: 30, angle: Math.PI / 2, spread: 2.6, speed: 220, gravity: 120 });
    });
  }

  /** Ticks while the results card counts the score up, then a chime when it lands. */
  private countUp(from: number): void {
    for (let t = 0; t < COUNT_MS; t += 70) this.later(from + t, () => this.sound("tick", 1 + (0.5 * t) / COUNT_MS, 0.6));
    this.later(from + COUNT_MS, () => {
      this.sound("good", 1.5, 0.9);
      this.buzz("success", from + COUNT_MS);
    });
  }

  private end(kind: "full" | "time", rows: number, now: number): void {
    const p = this.juice.particles;
    if (this.sinks.countUp !== false) this.countUp(now + (kind === "full" ? CARD_DELAY_FULL : CARD_DELAY_TIME) + CARD_IN_MS);
    if (kind === "full") {
      this.sound("miss", 0.9, 1);
      this.buzz("gameover", now);
      this.juice.camera.addTrauma(0.45);
      this.later(now + CRASH_MS, () => {
        this.sound("hit", 0.55, 1);
        this.sound("end", 1, 0.9);
        this.juice.camera.addTrauma(0.9);
        this.juice.flash.trigger("#fff6d8", 0.25);
        for (let k = 0; k < 8; k++) p.emit({ kind: "dust", x: lx(60 + k * 40), y: lx(FLOOR_Y), count: 6, colors: DUST, speed: 160, angle: -Math.PI / 2, spread: 1.6, size: 12, lifeMs: 900 });
      });
      return;
    }
    this.sound(rows > 0 ? "victory" : "end", 1, 0.9);
    this.buzz(rows > 0 ? "victory" : "gameover", now);
    this.juice.camera.addTrauma(0.2);
    if (rows > 0) p.emit({ kind: "confetti", x: 180, y: 640, count: 80, spread: 1.2, speed: 900, colors: ["#e8bc60", "#5aea98", "#8af0b4", "#ffffff", "#ff8a5e"] });
  }
}
