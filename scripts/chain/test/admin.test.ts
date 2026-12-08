import { describe, expect, test } from "bun:test";
import { addressToBase58, isFullySigned, missingSigners, transactionFromBase64, transactionToBase64 } from "@baton/chain";
import { runInit } from "../lib/init";
import { rotateBlockhash, sendRotate, signCold, signNew } from "../lib/rotate";
import { FakeChain } from "./fake-chain";
import { newSigner, recordingSleep, rpcOf, testKeys, WINDOW_OPEN, type TestKeys } from "./helpers";

async function chainOf(keys: TestKeys, initialized: boolean): Promise<FakeChain> {
  return new FakeChain(keys.config, { resultKey: keys.result.address, initialized }, WINDOW_OPEN);
}

function depsOf(chain: FakeChain) {
  const { sleep } = recordingSleep();
  return { rpc: rpcOf(chain, sleep), sleep, pollIntervalMs: 0 };
}

describe("runInit", () => {
  test("creates State with the engraved result key", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, false);
    const out = await runInit(depsOf(chain), { cluster: "local", config: keys.config, payer: keys.deployer, dryRun: false, maxBuilds: 2 });
    expect([out.code, out.output.status]).toEqual([0, "initialized"]);
    expect(chain.ledger.initialized).toBe(true);
    expect(addressToBase58(chain.ledger.resultKey)).toBe(addressToBase58(keys.result.address));
    expect(out.output.signature).toBe(chain.landed[0]!.signature);
  });

  test("a second run sends nothing", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, true);
    const out = await runInit(depsOf(chain), { cluster: "local", config: keys.config, payer: keys.deployer, dryRun: false, maxBuilds: 2 });
    expect([out.code, out.output.status]).toEqual([0, "already-initialized"]);
    expect(chain.count("sendTransaction")).toBe(0);
  });

  test("an expired blockhash is rebuilt, and a State created meanwhile ends the run", async () => {
    const keys = await testKeys();
    const rebuilt = await chainOf(keys, false);
    rebuilt.heightStep = 50;
    rebuilt.dropTransactions = 1;
    const first = await runInit(depsOf(rebuilt), { cluster: "local", config: keys.config, payer: keys.deployer, dryRun: false, maxBuilds: 2 });
    expect([first.code, first.output.status, rebuilt.count("getLatestBlockhash")]).toEqual([0, "initialized", 2]);
    const raced = await chainOf(keys, false);
    raced.heightStep = 50;
    raced.dropTransactions = 1;
    raced.onHeight = (height) => {
      if (height > 1_150) raced.ledger = { ...raced.ledger, initialized: true };
    };
    const second = await runInit(depsOf(raced), { cluster: "local", config: keys.config, payer: keys.deployer, dryRun: false, maxBuilds: 2 });
    expect([second.code, second.output.status, raced.count("getLatestBlockhash")]).toEqual([0, "already-initialized", 1]);
  });

  test("dry run simulates only", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, false);
    const out = await runInit(depsOf(chain), { cluster: "local", config: keys.config, payer: keys.deployer, dryRun: true, maxBuilds: 2 });
    expect([out.code, out.output.status]).toEqual([0, "dry-run"]);
    expect(chain.ledger.initialized).toBe(false);
  });
});

describe("rotate in two offline steps", () => {
  async function partial(keys: TestKeys, chain: FakeChain, next = keys.result) {
    const { blockhash } = await rotateBlockhash(depsOf(chain).rpc);
    return signCold({ config: keys.config, newResultKey: next.address, cold: keys.cold, blockhash, feePayer: "newResultKey" });
  }

  test("cold key signs, base64 in between, new key completes, then a separate send", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, true);
    const next = await newSigner();
    const half = await partial(keys, chain, next);
    if (!half.ok) throw new Error(half.error);
    const decoded = transactionFromBase64(half.value);
    expect(decoded.ok && missingSigners(decoded.value).map(addressToBase58)).toEqual([addressToBase58(next.address)]);
    const full = await signNew({ config: keys.config, transaction: half.value, next });
    if (!full.ok) throw new Error(full.error);
    const decodedFull = transactionFromBase64(full.value);
    expect(decodedFull.ok && isFullySigned(decodedFull.value)).toBe(true);
    const out = await sendRotate(depsOf(chain), { cluster: "local", config: keys.config, transaction: full.value });
    expect([out.code, out.output.status]).toEqual([0, "rotated"]);
    expect(addressToBase58(chain.ledger.resultKey)).toBe(addressToBase58(next.address));
    expect(out.output.newResultKey).toBe(addressToBase58(next.address));
  });

  test("the cold step refuses a key that is not the cold key", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, true);
    const { blockhash } = await rotateBlockhash(depsOf(chain).rpc);
    const out = await signCold({ config: keys.config, newResultKey: (await newSigner()).address, cold: await newSigner(), blockhash, feePayer: "newResultKey" });
    expect(out.ok).toBe(false);
  });

  test("the cold step refuses the cold key itself as the new result key", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, true);
    const { blockhash } = await rotateBlockhash(depsOf(chain).rpc);
    const out = await signCold({ config: keys.config, newResultKey: keys.cold.address, cold: keys.cold, blockhash, feePayer: "newResultKey" });
    expect(out.ok).toBe(false);
  });

  test("the new key refuses a transaction made for another key", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, true);
    const half = await partial(keys, chain, await newSigner());
    if (!half.ok) throw new Error(half.error);
    const out = await signNew({ config: keys.config, transaction: half.value, next: await newSigner() });
    expect(out.ok).toBe(false);
  });

  test("the new key refuses a transaction the cold key has not signed", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, true);
    const next = await newSigner();
    const half = await partial(keys, chain, next);
    if (!half.ok) throw new Error(half.error);
    const decoded = transactionFromBase64(half.value);
    if (!decoded.ok) throw new Error(decoded.error);
    const blank = { ...decoded.value, signatures: decoded.value.signatures.map((s) => new Uint8Array(s.length)) };
    const out = await signNew({ config: keys.config, transaction: transactionToBase64(blank), next });
    expect(out.ok).toBe(false);
  });

  test("send refuses a partially signed transaction", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, true);
    const half = await partial(keys, chain, await newSigner());
    if (!half.ok) throw new Error(half.error);
    const out = await sendRotate(depsOf(chain), { cluster: "local", config: keys.config, transaction: half.value });
    expect([out.code, out.output.status]).toEqual([1, "not-signed"]);
    expect(chain.count("sendTransaction")).toBe(0);
  });

  test("a rotation to the current key is already done and sends nothing", async () => {
    const keys = await testKeys();
    const chain = await chainOf(keys, true);
    const half = await partial(keys, chain, keys.result);
    if (!half.ok) throw new Error(half.error);
    const full = await signNew({ config: keys.config, transaction: half.value, next: keys.result });
    if (!full.ok) throw new Error(full.error);
    const out = await sendRotate(depsOf(chain), { cluster: "local", config: keys.config, transaction: full.value });
    expect([out.code, out.output.status]).toEqual([0, "already-rotated"]);
    expect(chain.count("sendTransaction")).toBe(0);
  });
});
