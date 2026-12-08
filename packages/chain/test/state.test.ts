import { describe, expect, test } from "bun:test";
import abi from "../../../programs/baton_pot/abi.json";
import { addressFromBase58, addressToBase58 } from "../src/address";
import { decodeState, STATE_SIZE } from "../src/state";

function stateBytes(tag: number, lastPaidDay: bigint, resultKey: Uint8Array): Uint8Array {
  const out = new Uint8Array(41);
  out[0] = tag;
  new DataView(out.buffer).setBigUint64(1, lastPaidDay, true);
  out.set(resultKey, 9);
  return out;
}

describe("State account", () => {
  const key = addressFromBase58(abi.clusters.devnet.initialResultKey);

  test("size comes from abi.json", () => {
    expect(STATE_SIZE).toBe(abi.accounts.state.size);
  });

  test("decodes tag, last paid day and result key at the abi offsets", () => {
    const decoded = decodeState(stateBytes(1, 20430n, key));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.value.lastPaidDay).toBe(20430n);
    expect(addressToBase58(decoded.value.resultKey)).toBe(abi.clusters.devnet.initialResultKey);
  });

  test("keeps a u64 day exact above 2^53", () => {
    const decoded = decodeState(stateBytes(1, (1n << 64n) - 1n, key));
    expect(decoded.ok && decoded.value.lastPaidDay).toBe((1n << 64n) - 1n);
  });

  test("rejects a wrong size or tag", () => {
    expect(decodeState(new Uint8Array(40))).toEqual({ ok: false, error: "invalid-size" });
    expect(decodeState(new Uint8Array(42))).toEqual({ ok: false, error: "invalid-size" });
    expect(decodeState(stateBytes(0, 0n, key))).toEqual({ ok: false, error: "invalid-tag" });
  });

  test("the decoded key is a copy", () => {
    const bytes = stateBytes(1, 3n, key);
    const decoded = decodeState(bytes);
    bytes.fill(0);
    expect(decoded.ok && addressToBase58(decoded.value.resultKey)).toBe(abi.clusters.devnet.initialResultKey);
  });
});
