import { err, ok, type Result } from "./result";

export interface InputEvent {
  readonly tick: number;
  readonly code: number;
  readonly x: number;
  readonly y: number;
}

export type InputDecodeError =
  | "truncated"
  | "varint-overflow"
  | "non-canonical"
  | "coord-range"
  | "tick-overflow";

export const MAX_TICK = 0x7fffffff;
export const MAX_CODE = 255;
export const MIN_COORD = -32768;
export const MAX_COORD = 32767;

const MAX_ZIGZAG = 0xffff;
const MAX_VARINT_BYTES = 5;
const LAST_VARINT_BYTE_MAX = 0x07;

const inRange = (value: number, min: number, max: number): boolean =>
  Number.isInteger(value) && value >= min && value <= max;

export function isValidEvent(event: InputEvent): boolean {
  return (
    inRange(event.tick, 0, MAX_TICK) &&
    inRange(event.code, 0, MAX_CODE) &&
    inRange(event.x, MIN_COORD, MAX_COORD) &&
    inRange(event.y, MIN_COORD, MAX_COORD)
  );
}

const zigzag = (n: number): number => ((n << 1) ^ (n >> 31)) >>> 0;
const unzigzag = (z: number): number => (z >>> 1) ^ -(z & 1);

function pushVarint(out: number[], value: number): void {
  let v = value;
  for (; v >= 0x80; v >>>= 7) out.push((v & 0x7f) | 0x80);
  out.push(v);
}

export function encodeInputs(events: readonly InputEvent[]): Uint8Array {
  const out: number[] = [];
  let previous = 0;
  for (const event of events) {
    if (!isValidEvent(event)) throw new RangeError(`encodeInputs: invalid event at tick ${event.tick}`);
    if (event.tick < previous) throw new RangeError("encodeInputs: ticks must not decrease");
    pushVarint(out, event.tick - previous);
    out.push(event.code);
    pushVarint(out, zigzag(event.x));
    pushVarint(out, zigzag(event.y));
    previous = event.tick;
  }
  return Uint8Array.from(out);
}

interface VarintRead {
  readonly value: number;
  readonly next: number;
}

function readVarint(bytes: Uint8Array, start: number): Result<VarintRead, InputDecodeError> {
  let value = 0;
  for (let i = 0; i < MAX_VARINT_BYTES; i++) {
    const byte = bytes[start + i];
    if (byte === undefined) return err("truncated");
    if (i === MAX_VARINT_BYTES - 1 && byte > LAST_VARINT_BYTE_MAX) break;
    value |= (byte & 0x7f) << (7 * i);
    if (byte < 0x80) {
      return byte === 0 && i > 0 ? err("non-canonical") : ok({ value, next: start + i + 1 });
    }
  }
  return err("varint-overflow");
}

function readCoord(bytes: Uint8Array, start: number): Result<VarintRead, InputDecodeError> {
  const read = readVarint(bytes, start);
  if (!read.ok) return read;
  if (read.value.value > MAX_ZIGZAG) return err("coord-range");
  return ok({ value: unzigzag(read.value.value), next: read.value.next });
}

function readEvent(
  bytes: Uint8Array,
  start: number,
  previous: number,
): Result<{ readonly event: InputEvent; readonly next: number }, InputDecodeError> {
  const delta = readVarint(bytes, start);
  if (!delta.ok) return delta;
  const tick = previous + delta.value.value;
  if (tick > MAX_TICK) return err("tick-overflow");
  const code = bytes[delta.value.next];
  if (code === undefined) return err("truncated");
  const x = readCoord(bytes, delta.value.next + 1);
  if (!x.ok) return x;
  const y = readCoord(bytes, x.value.next);
  if (!y.ok) return y;
  return ok({ event: { tick, code, x: x.value.value, y: y.value.value }, next: y.value.next });
}

export function decodeInputs(bytes: Uint8Array): Result<readonly InputEvent[], InputDecodeError> {
  const events: InputEvent[] = [];
  let pos = 0;
  let previous = 0;
  while (pos < bytes.length) {
    const read = readEvent(bytes, pos, previous);
    if (!read.ok) return read;
    events.push(read.value.event);
    previous = read.value.event.tick;
    pos = read.value.next;
  }
  return ok(events);
}
