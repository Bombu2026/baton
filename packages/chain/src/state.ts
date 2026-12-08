import { err, ok, type Result } from "@baton/engine";
import { STATE_LAYOUT } from "./abi";
import type { Address } from "./address";

export type PotState = {
  readonly lastPaidDay: bigint;
  readonly resultKey: Address;
};
export type StateError = "invalid-size" | "invalid-tag" | "invalid-layout";

export const STATE_SIZE = STATE_LAYOUT.size;

function fieldOf(name: string) {
  const field = STATE_LAYOUT.fields.find((f) => f.name === name);
  if (field === undefined || field.size === undefined) throw new Error(`abi.json State has no field ${name}`);
  return { offset: field.offset, size: field.size, value: field.value };
}

const TAG = fieldOf("tag");
const LAST_PAID_DAY = fieldOf("lastPaidDay");
const RESULT_KEY = fieldOf("resultKey");

// Decodes the 41 bytes of `State` with the offsets of abi.json. The owner check (the program
// id) belongs to the caller, who has the account info.
export function decodeState(data: Uint8Array): Result<PotState, StateError> {
  if (data.length !== STATE_SIZE) return err("invalid-size");
  if (TAG.size !== 1 || LAST_PAID_DAY.size !== 8) return err("invalid-layout");
  if (data[TAG.offset] !== TAG.value) return err("invalid-tag");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return ok({
    lastPaidDay: view.getBigUint64(LAST_PAID_DAY.offset, true),
    resultKey: data.slice(RESULT_KEY.offset, RESULT_KEY.offset + RESULT_KEY.size),
  });
}
