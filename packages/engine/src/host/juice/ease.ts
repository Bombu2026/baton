// Display-side motion maths. Wall-clock time and Math.sin/cos are fine here: nothing in this
// folder feeds the simulation.

export type Ease = (t: number) => number;

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;
const BACK = 1.70158;
const BACK_IN_OUT = BACK * 1.525;
const ELASTIC_PERIOD = TAU / 3;
const BOUNCE_N = 7.5625;
const BOUNCE_D = 2.75;

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
export const clamp01 = (t: number): number => (t > 0 ? (t < 1 ? t : 1) : 0);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, value: number): number => (a === b ? 0 : (value - a) / (b - a));

export function remap(value: number, inA: number, inB: number, outA: number, outB: number, clamped = false): number {
  const t = invLerp(inA, inB, value);
  return lerp(outA, outB, clamped ? clamp01(t) : t);
}

export function wrapAngle(angle: number): number {
  const wrapped = angle - TAU * Math.floor((angle + Math.PI) / TAU);
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

export const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

// Exponential smoothing towards a target. `lambda` is per second; the result does not depend on
// how the time is sliced into frames.
export function damp(current: number, target: number, lambda: number, dtMs: number): number {
  if (!Number.isFinite(dtMs) || dtMs <= 0) return current;
  return target + (current - target) * Math.exp((-lambda * dtMs) / 1000);
}

const guarded = (fn: Ease): Ease => (t) => fn(clamp01(t));
const mirror = (fn: Ease): Ease => (t) => 1 - fn(1 - t);
const both = (fn: Ease): Ease => (t) => (t < 0.5 ? fn(2 * t) / 2 : 1 - fn(2 - 2 * t) / 2);

const inQuad: Ease = (t) => t * t;
const inCubic: Ease = (t) => t * t * t;
const inQuart: Ease = (t) => t * t * t * t;
const inQuint: Ease = (t) => t * t * t * t * t;
const inSine: Ease = (t) => 1 - Math.cos(t * HALF_PI);
const inExpo: Ease = (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10));
const inCirc: Ease = (t) => 1 - Math.sqrt(1 - t * t);
const inBack: Ease = (t) => (BACK + 1) * t * t * t - BACK * t * t;
const inBackSoft: Ease = (t) => (BACK_IN_OUT + 1) * t * t * t - BACK_IN_OUT * t * t;
const outElastic: Ease = (t) =>
  t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ELASTIC_PERIOD) + 1;

const bounceArc = (t: number, centre: number, floor: number): number => {
  const u = t - centre / BOUNCE_D;
  return BOUNCE_N * u * u + floor;
};

function outBounce(t: number): number {
  if (t < 1 / BOUNCE_D) return BOUNCE_N * t * t;
  if (t < 2 / BOUNCE_D) return bounceArc(t, 1.5, 0.75);
  if (t < 2.5 / BOUNCE_D) return bounceArc(t, 2.25, 0.9375);
  return bounceArc(t, 2.625, 0.984375);
}

const family = (fn: Ease): readonly [Ease, Ease, Ease] => [guarded(fn), guarded(mirror(fn)), guarded(both(fn))];
const [easeInQuad, easeOutQuad, easeInOutQuad] = family(inQuad);
const [easeInCubic, easeOutCubic, easeInOutCubic] = family(inCubic);
const [easeInQuart, easeOutQuart, easeInOutQuart] = family(inQuart);
const [easeInQuint, easeOutQuint, easeInOutQuint] = family(inQuint);
const [easeInSine, easeOutSine, easeInOutSine] = family(inSine);
const [easeInExpo, easeOutExpo, easeInOutExpo] = family(inExpo);
const [easeInCirc, easeOutCirc, easeInOutCirc] = family(inCirc);
const [easeInBack, easeOutBack] = family(inBack);
const easeInOutBack = guarded(both(inBackSoft));
const [easeInElastic, easeOutElastic, easeInOutElastic] = family(mirror(outElastic));
const [easeInBounce, easeOutBounce, easeInOutBounce] = family(mirror(outBounce));

export const ease = {
  linear: guarded((t) => t),
  inQuad: easeInQuad,
  outQuad: easeOutQuad,
  inOutQuad: easeInOutQuad,
  inCubic: easeInCubic,
  outCubic: easeOutCubic,
  inOutCubic: easeInOutCubic,
  inQuart: easeInQuart,
  outQuart: easeOutQuart,
  inOutQuart: easeInOutQuart,
  inQuint: easeInQuint,
  outQuint: easeOutQuint,
  inOutQuint: easeInOutQuint,
  inSine: easeInSine,
  outSine: easeOutSine,
  inOutSine: easeInOutSine,
  inExpo: easeInExpo,
  outExpo: easeOutExpo,
  inOutExpo: easeInOutExpo,
  inCirc: easeInCirc,
  outCirc: easeOutCirc,
  inOutCirc: easeInOutCirc,
  inBack: easeInBack,
  outBack: easeOutBack,
  inOutBack: easeInOutBack,
  inElastic: easeInElastic,
  outElastic: easeOutElastic,
  inOutElastic: easeInOutElastic,
  inBounce: easeInBounce,
  outBounce: easeOutBounce,
  inOutBounce: easeInOutBounce,
} as const satisfies Record<string, Ease>;

export type EaseName = keyof typeof ease;
