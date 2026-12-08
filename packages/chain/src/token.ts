import { err, ok, type Result } from "@baton/engine";
import type { Address } from "./address";

// SPL token account (Token-2022 base layout): mint 0..32, owner 32..64, amount 64..72,
// state at 108, 165 bytes; with extensions, AccountType at 165 must be 2 (Account).
export type TokenAccount = { readonly mint: Address; readonly owner: Address; readonly amount: bigint };
export type TokenAccountError = "invalid-size" | "not-an-account" | "uninitialized";

const BASE_SIZE = 165;
const ACCOUNT_TYPE_OFFSET = 165;
const ACCOUNT_TYPE_ACCOUNT = 2;
const STATE_OFFSET = 108;
const AMOUNT_OFFSET = 64;

export function decodeTokenAccount(data: Uint8Array): Result<TokenAccount, TokenAccountError> {
  if (data.length < BASE_SIZE) return err("invalid-size");
  if (data.length > BASE_SIZE && data[ACCOUNT_TYPE_OFFSET] !== ACCOUNT_TYPE_ACCOUNT) return err("not-an-account");
  if (data[STATE_OFFSET] === 0) return err("uninitialized");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return ok({
    mint: data.slice(0, 32),
    owner: data.slice(32, 64),
    amount: view.getBigUint64(AMOUNT_OFFSET, true),
  });
}
