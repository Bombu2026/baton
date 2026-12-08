import { clamp } from "./ease";

export interface SpringConfig {
  /** Natural frequency in hertz: how fast the spring moves. */
  readonly frequency: number;
  /** Damping ratio: below 1 it overshoots, 1 is critical, above 1 it crawls in. */
  readonly damping: number;
}

export interface SpringState {
  readonly value: number;
  /** Units per second. */
  readonly velocity: number;
}

export const SPRING = {
  snappy: { frequency: 4, damping: 0.85 },
  bouncy: { frequency: 3, damping: 0.4 },
  wobbly: { frequency: 2, damping: 0.2 },
  gentle: { frequency: 1.5, damping: 1 },
} as const satisfies Record<string, SpringConfig>;

const MAX_STEP_MS = 250;
const CRITICAL_BAND = 1e-4;

// Closed-form damped harmonic oscillator: exact for any step, so the motion is the same at
// 30, 60 or 144 frames per second.
function solve(x: number, v: number, omega: number, zeta: number, t: number): SpringState {
  if (Math.abs(zeta - 1) < CRITICAL_BAND) {
    const c2 = v + omega * x;
    const e = Math.exp(-omega * t);
    return { value: (x + c2 * t) * e, velocity: (c2 - omega * (x + c2 * t)) * e };
  }
  if (zeta < 1) {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const a = zeta * omega;
    const c2 = (v + a * x) / wd;
    const e = Math.exp(-a * t);
    const cos = Math.cos(wd * t);
    const sin = Math.sin(wd * t);
    return {
      value: e * (x * cos + c2 * sin),
      velocity: e * ((c2 * wd - a * x) * cos - (x * wd + a * c2) * sin),
    };
  }
  const root = Math.sqrt(zeta * zeta - 1);
  const r1 = -omega * (zeta - root);
  const r2 = -omega * (zeta + root);
  const c2 = (v - r1 * x) / (r2 - r1);
  const c1 = x - c2;
  const e1 = Math.exp(r1 * t);
  const e2 = Math.exp(r2 * t);
  return { value: c1 * e1 + c2 * e2, velocity: r1 * c1 * e1 + r2 * c2 * e2 };
}

export function stepSpring(state: SpringState, target: number, config: SpringConfig, dtMs: number): SpringState {
  if (!Number.isFinite(dtMs) || dtMs <= 0) return state;
  const omega = 2 * Math.PI * Math.max(0.01, config.frequency);
  const zeta = Math.max(0, config.damping);
  const t = Math.min(dtMs, MAX_STEP_MS) / 1000;
  const next = solve(state.value - target, state.velocity, omega, zeta, t);
  return { value: next.value + target, velocity: next.velocity };
}

export const isSpringAtRest = (state: SpringState, target: number, epsilon = 1e-3): boolean =>
  Math.abs(state.value - target) < epsilon && Math.abs(state.velocity) < epsilon;

export interface Stretch {
  readonly sx: number;
  readonly sy: number;
}

const MIN_SQUASH = -0.9;
const MAX_STRETCH = 3;

// Positive amounts stretch tall, negative ones squash flat. The area stays the same.
export function squashStretch(amount: number): Stretch {
  if (!Number.isFinite(amount)) return { sx: 1, sy: 1 };
  const sy = 1 + clamp(amount, MIN_SQUASH, MAX_STRETCH);
  return { sx: 1 / sy, sy };
}

export interface VelocityStretch extends Stretch {
  /** Rotate by `angle`, then scale by (sx, sy): x runs along the velocity. */
  readonly angle: number;
}

export function velocityStretch(vx: number, vy: number, factor: number, max: number): VelocityStretch {
  const speed = Math.hypot(vx, vy);
  if (!(speed > 0) || !Number.isFinite(speed)) return { angle: 0, sx: 1, sy: 1 };
  const s = Math.min(speed * factor, max);
  return { angle: Math.atan2(vy, vx), sx: 1 + s, sy: 1 / (1 + s) };
}
