import { concatBytes, isU32, u32le, utf8 } from "./bytes";
import { sha256 } from "./sha256";

const DAY_TAG = utf8("baton/day/v1");
const PLAYER_TAG = utf8("baton/player/v1");
const SECONDS_PER_DAY = 86_400;
const SEED_BYTES = 32;

// SHA-256("baton/app-salt/dev/v1"). Stands in for the contract id until the contract is deployed.
export const APP_SALT_DEV: Uint8Array = new Uint8Array([
  0x88, 0x42, 0x4a, 0x58, 0x27, 0x0f, 0xd6, 0x08, 0xf6, 0xba, 0x5e, 0xe1, 0xc2, 0xa6, 0x8d, 0x5b,
  0xfd, 0x26, 0xb7, 0xb3, 0x0f, 0xe6, 0x0b, 0xba, 0xa8, 0x6c, 0x7b, 0xac, 0x88, 0x86, 0xac, 0xb3,
]);

export function daySeed(day: number, appSalt: Uint8Array): Uint8Array {
  if (!isU32(day)) throw new RangeError(`daySeed: day ${day} is not a u32`);
  return sha256(concatBytes(DAY_TAG, appSalt, u32le(day)));
}

export function playerSeed(daySeedBytes: Uint8Array, pubkey32: Uint8Array): Uint8Array {
  if (daySeedBytes.length !== SEED_BYTES || pubkey32.length !== SEED_BYTES) {
    throw new RangeError("playerSeed: day seed and public key must be 32 bytes");
  }
  return sha256(concatBytes(PLAYER_TAG, daySeedBytes, pubkey32));
}

export function dayFromUnixSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(`dayFromUnixSeconds: ${seconds} is not a non-negative finite number`);
  }
  return Math.floor(seconds / SECONDS_PER_DAY);
}
