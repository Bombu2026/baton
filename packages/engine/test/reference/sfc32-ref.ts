// Independent BigInt model of sfc32 (PractRand, Chris Doty-Humphrey), used as a test oracle only.
const MASK = 0xffffffffn;

export type RefState = readonly [bigint, bigint, bigint, bigint];

export function refNext(state: RefState): { value: number; state: RefState } {
  const [a, b, c, d] = state;
  const t = (a + b + d) & MASK;
  const rotated = ((c << 21n) | (c >> 11n)) & MASK;
  return {
    value: Number(t),
    state: [b ^ (b >> 9n), (c + (c << 3n)) & MASK, (rotated + t) & MASK, (d + 1n) & MASK],
  };
}

export function refFromSeed(seed: Uint8Array): RefState {
  const word = (i: number): bigint =>
    BigInt(seed[i * 4]!) |
    (BigInt(seed[i * 4 + 1]!) << 8n) |
    (BigInt(seed[i * 4 + 2]!) << 16n) |
    (BigInt(seed[i * 4 + 3]!) << 24n);
  let state: RefState = [word(0) ^ word(4), word(1) ^ word(5), word(2) ^ word(6), word(3) ^ word(7)];
  for (let i = 0; i < 12; i++) state = refNext(state).state;
  return state;
}

export function refInt(state: RefState, n: number): { value: number; state: RefState } {
  const threshold = 4294967296 % n;
  let current = state;
  for (;;) {
    const draw = refNext(current);
    current = draw.state;
    if (draw.value >= threshold) return { value: draw.value % n, state: current };
  }
}

export function refShuffle<T>(state: RefState, items: readonly T[]): { items: T[]; state: RefState } {
  const out = [...items];
  let current = state;
  for (let i = out.length - 1; i > 0; i--) {
    const draw = refInt(current, i + 1);
    current = draw.state;
    const j = draw.value;
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return { items: out, state: current };
}
