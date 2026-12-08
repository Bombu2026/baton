import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../constants";

export interface Flash {
  trigger(color: string, alpha: number, durationMs?: number): void;
  update(dtMs: number): void;
  draw(ctx: CanvasRenderingContext2D, width: number, height: number): void;
  reset(): void;
  readonly alpha: number;
}

export const REDUCED_FLASH = 0.3;
export const REDUCED_FLASH_CAP = 0.2;
const FULL_FLASH_CAP = 0.85;
const DEFAULT_FLASH_MS = 160;
const VISIBLE = 0.002;

export function flashAlpha(peak: number, ageMs: number, durationMs: number): number {
  if (!(durationMs > 0) || ageMs >= durationMs) return 0;
  const left = 1 - Math.max(0, ageMs) / durationMs;
  return peak * left * left;
}

class ScreenFlash implements Flash {
  private color = "#ffffff";
  private peak = 0;
  private age = 0;
  private duration = DEFAULT_FLASH_MS;
  private readonly reduced: boolean;

  constructor(reducedMotion: boolean) {
    this.reduced = reducedMotion;
  }

  get alpha(): number {
    return flashAlpha(this.peak, this.age, this.duration);
  }

  trigger(color: string, alpha: number, durationMs = DEFAULT_FLASH_MS): void {
    if (!(alpha > 0)) return;
    const peak = this.reduced ? Math.min(alpha * REDUCED_FLASH, REDUCED_FLASH_CAP) : Math.min(alpha, FULL_FLASH_CAP);
    if (peak < this.alpha) return;
    this.color = color;
    this.peak = peak;
    this.age = 0;
    this.duration = durationMs;
  }

  update(dtMs: number): void {
    if (Number.isFinite(dtMs) && dtMs > 0) this.age += dtMs;
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const alpha = this.alpha;
    if (alpha < VISIBLE) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.color;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  reset(): void {
    this.peak = 0;
  }
}

export const createFlash = (reducedMotion = false): Flash => new ScreenFlash(reducedMotion);

export interface SpeedLineOptions {
  readonly random?: () => number;
  readonly count?: number;
  readonly color?: string;
  readonly cx?: number;
  readonly cy?: number;
  readonly width?: number;
  readonly height?: number;
  readonly reducedMotion?: boolean;
}

const TAU = Math.PI * 2;
const REDUCED_SPEED = 0.4;

// Radial anime-style lines that rush in from the edges. Redrawn at random every frame on purpose:
// the flicker is the effect. Intensity 0 draws nothing.
export function drawSpeedLines(ctx: CanvasRenderingContext2D, intensity: number, o: SpeedLineOptions = {}): void {
  if (!(intensity > 0)) return;
  const random = o.random ?? Math.random;
  const width = o.width ?? LOGICAL_WIDTH;
  const height = o.height ?? LOGICAL_HEIGHT;
  const cx = o.cx ?? width / 2;
  const cy = o.cy ?? height / 2;
  const level = Math.min(1, intensity) * (o.reducedMotion === true ? REDUCED_SPEED : 1);
  const outer = Math.hypot(width, height) / 2;
  const count = Math.max(1, Math.floor(o.count ?? 28));
  ctx.save();
  ctx.strokeStyle = o.color ?? "#ffffff";
  ctx.globalAlpha = 0.15 + 0.45 * level;
  ctx.lineWidth = 1.5 + 2.5 * level;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let k = 0; k < count; k++) {
    const angle = random() * TAU;
    const inner = outer * (0.95 - 0.45 * level * (0.5 + 0.5 * random()));
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
  }
  ctx.stroke();
  ctx.restore();
}
