export type RngState = readonly [number, number, number, number];

export interface RngDraw {
  readonly value: number;
  readonly state: RngState;
}

const SEED_BYTES = 32;
const WARMUP_DRAWS = 12;
const TWO_POW_32 = 0x100000000;

export function rngNext(state: RngState): RngDraw {
  const [a, b, c, d] = state;
  const t = (((a + b) | 0) + d) | 0;
  const rotated = (c << 21) | (c >>> 11);
  return {
    value: t >>> 0,
    state: [b ^ (b >>> 9), (c + (c << 3)) | 0, (rotated + t) | 0, (d + 1) | 0],
  };
}

function readWord(seed: Uint8Array, index: number): number {
  const o = index * 4;
  return seed[o]! | (seed[o + 1]! << 8) | (seed[o + 2]! << 16) | (seed[o + 3]! << 24);
}

export function rngFromSeed(seed32: Uint8Array): RngState {
  if (seed32.length !== SEED_BYTES) throw new RangeError(`rngFromSeed: expected ${SEED_BYTES} bytes`);
  let state: RngState = [
    readWord(seed32, 0) ^ readWord(seed32, 4),
    readWord(seed32, 1) ^ readWord(seed32, 5),
    readWord(seed32, 2) ^ readWord(seed32, 6),
    readWord(seed32, 3) ^ readWord(seed32, 7),
  ];
  for (let i = 0; i < WARMUP_DRAWS; i++) state = rngNext(state).state;
  return state;
}

export function rngInt(state: RngState, n: number): RngDraw {
  if (!Number.isInteger(n) || n < 1 || n > TWO_POW_32) {
    throw new RangeError(`rngInt: bound ${n} is not an integer in [1, 2^32]`);
  }
  const threshold = TWO_POW_32 % n;
  let draw = rngNext(state);
  while (draw.value < threshold) draw = rngNext(draw.state);
  return { value: draw.value % n, state: draw.state };
}

export function shuffle<T>(state: RngState, items: readonly T[]): { readonly items: readonly T[]; readonly state: RngState } {
  const out = [...items];
  let current = state;
  for (let i = out.length - 1; i > 0; i--) {
    const draw = rngInt(current, i + 1);
    current = draw.state;
    const j = draw.value;
    const picked = out[j]!;
    out[j] = out[i]!;
    out[i] = picked;
  }
  return { items: out, state: current };
}
