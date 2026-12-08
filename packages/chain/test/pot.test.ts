import { describe, expect, test } from "bun:test";
import { concatBytes, toHex } from "@baton/engine";
import abi from "../../../programs/baton_pot/abi.json";
import { clusterConfig, customClusterConfig, type ClusterConfig } from "../src/abi";
import { addressFromBase58, addressToBase58 } from "../src/address";
import { base64Encode } from "../src/base64";
import { signerFromSecretKey, type Signer } from "../src/keypair";
import { buildInitTransaction, buildPayTransaction, buildRotateTransaction, isExpectedRotateTransaction, readPot } from "../src/pot";
import { createRpcClient } from "../src/rpc";
import {
  serializeTransaction,
  signTransaction,
  transactionFromBase64,
  transactionToBase64,
} from "../src/transaction";
import { result, scriptedFetch } from "./fake-fetch";
import { hexBytes, vectors, type ClusterCase } from "./vectors";

const t = vectors.messages.testCluster;
const test_ = customClusterConfig({
  programId: addressFromBase58(t.programId),
  mint: addressFromBase58(t.mint),
  coldKey: addressFromBase58(t.coldKey),
  initialResultKey: addressFromBase58(t.coldKey),
});
const configOf = (c: ClusterCase): ClusterConfig => (c.cluster === "test" ? test_ : clusterConfig(c.cluster));
const casesOf = (kind: ClusterCase["kind"]) => vectors.messages.cases.filter((c) => c.kind === kind);
const memoOf = (c: ClusterCase) => new TextDecoder().decode(hexBytes(c.memoHex!));
const U64_MAX = (1n << 64n) - 1n;

async function signersOf(c: ClusterCase): Promise<readonly Signer[]> {
  return Promise.all(
    c.case.signerSeeds!.map((seed, i) =>
      signerFromSecretKey(concatBytes(hexBytes(seed), addressFromBase58(c.case.signerAddresses![i]!))),
    ),
  );
}

function payOf(c: ClusterCase) {
  const max = c.case.label.includes("max");
  return buildPayTransaction({
    config: configOf(c),
    resultKey: addressFromBase58(c.case.payer),
    winner: addressFromBase58(c.winner!),
    day: max ? U64_MAX : BigInt(c.day!),
    memo: memoOf(c),
    recentBlockhash: c.case.recentBlockhash,
    computeUnitLimit: c.computeUnitLimit!,
    computeUnitPriceMicroLamports: max ? U64_MAX : BigInt(c.computeUnitPrice!),
  });
}

describe("buildPayTransaction", () => {
  for (const c of casesOf("pay")) {
    test(`equals the Rust message: ${c.case.label}`, async () => {
      const built = payOf(c);
      expect(toHex(built.transaction.messageBytes)).toBe(c.case.message);
      expect(addressToBase58(built.destination)).toBe(c.case.instructions[3]!.accounts[4]!.address);
      if (c.case.signerSeeds !== undefined) {
        const signed = await signTransaction(built.transaction, await signersOf(c));
        expect(toHex(serializeTransaction(signed))).toBe(c.case.transaction!);
      }
    });
  }

  test("refuses the pot as winner, an empty or oversize memo, and a day outside u64", () => {
    const c = casesOf("pay").find((x) => x.cluster === "devnet")!;
    const base = {
      config: clusterConfig("devnet"),
      resultKey: addressFromBase58(c.case.payer),
      winner: addressFromBase58(c.winner!),
      day: 20430n,
      memo: "m",
      recentBlockhash: c.case.recentBlockhash,
      computeUnitLimit: 200000,
      computeUnitPriceMicroLamports: 0n,
    };
    expect(() => buildPayTransaction({ ...base, winner: clusterConfig("devnet").pot })).toThrow("pot");
    expect(() => buildPayTransaction({ ...base, memo: "" })).toThrow(RangeError);
    expect(() => buildPayTransaction({ ...base, memo: "é".repeat(129) })).toThrow(RangeError);
    expect(buildPayTransaction({ ...base, memo: "é".repeat(128) }).transaction.message.instructions[3]!.data.length).toBe(265);
    expect(() => buildPayTransaction({ ...base, day: -1n })).toThrow(RangeError);
    expect(() => buildPayTransaction({ ...base, recentBlockhash: "bad" })).toThrow();
  });
});

describe("buildRotateTransaction", () => {
  for (const c of casesOf("rotate")) {
    test(`equals the Rust message: ${c.case.label}`, () => {
      const tx = buildRotateTransaction({
        config: configOf(c),
        newResultKey: addressFromBase58(c.newResultKey!),
        feePayer: c.feePayer!,
        recentBlockhash: c.case.recentBlockhash,
      });
      expect(toHex(tx.messageBytes)).toBe(c.case.message);
    });
  }

  test("offline flow: the cold key signs, base64 travels, the new key checks and completes", async () => {
    const c = casesOf("rotate").find((x) => x.cluster === "test" && x.feePayer === "newResultKey")!;
    const [cold, fresh] = await signersOf(c);
    const newResultKey = addressFromBase58(c.newResultKey!);
    const unsigned = buildRotateTransaction({ config: test_, newResultKey, feePayer: "newResultKey", recentBlockhash: c.case.recentBlockhash });
    const wire = transactionToBase64(await signTransaction(unsigned, [cold!]));
    expect(wire).toBe(base64Encode(hexBytes(c.case.partiallySigned!)));

    const received = transactionFromBase64(wire);
    if (!received.ok) throw new Error(received.error);
    expect(isExpectedRotateTransaction(received.value, test_, newResultKey)).toBe(true);
    expect(isExpectedRotateTransaction(received.value, test_, test_.coldKey)).toBe(false);
    expect(isExpectedRotateTransaction(received.value, clusterConfig("devnet"), newResultKey)).toBe(false);
    const complete = await signTransaction(received.value, [fresh!]);
    expect(toHex(serializeTransaction(complete))).toBe(c.case.transaction!);
  });

  test("refuses the cold key or the null key as new result key", () => {
    const config = clusterConfig("devnet");
    const recentBlockhash = vectors.messages.cases[0]!.case.recentBlockhash;
    expect(() => buildRotateTransaction({ config, newResultKey: config.coldKey, recentBlockhash })).toThrow("cold");
    expect(() => buildRotateTransaction({ config, newResultKey: new Uint8Array(32), recentBlockhash })).toThrow("null");
  });
});

describe("buildInitTransaction", () => {
  for (const c of casesOf("init")) {
    test(`equals the Rust message: ${c.case.label}`, async () => {
      const tx = buildInitTransaction({ config: configOf(c), payer: addressFromBase58(c.case.payer), recentBlockhash: c.case.recentBlockhash });
      expect(toHex(tx.messageBytes)).toBe(c.case.message);
      if (c.case.signerSeeds !== undefined) {
        const signed = await signTransaction(tx, await signersOf(c));
        expect(toHex(serializeTransaction(signed))).toBe(c.case.transaction!);
      }
    });
  }
});

describe("readPot", () => {
  const config = clusterConfig("devnet");
  const resultKey = addressFromBase58(abi.clusters.devnet.initialResultKey);
  const stateData = (): Uint8Array => {
    const out = new Uint8Array(41);
    out[0] = 1;
    new DataView(out.buffer).setBigUint64(1, 20430n, true);
    out.set(resultKey, 9);
    return out;
  };
  const tokenData = (mint: Uint8Array, owner: Uint8Array, amount: bigint): Uint8Array => {
    const out = new Uint8Array(170);
    out.set(mint, 0);
    out.set(owner, 32);
    new DataView(out.buffer).setBigUint64(64, amount, true);
    out[108] = 1;
    out[165] = 2;
    return out;
  };
  const account = (data: Uint8Array, owner: string) => ({
    data: [base64Encode(data), "base64"],
    executable: false,
    lamports: 1_000_000,
    owner,
    space: data.length,
  });

  function reader(state: unknown, ata: unknown) {
    const fake = scriptedFetch((call) => {
      const address = (call.params as [string])[0];
      if (address === addressToBase58(config.state)) return result({ context: { slot: 1 }, value: state });
      if (address === addressToBase58(config.potTokenAccount)) return result({ context: { slot: 1 }, value: ata });
      throw new Error(`unexpected ${address}`);
    });
    return createRpcClient({ url: "http://127.0.0.1:8899", fetch: fake.fetch });
  }

  test("reads State and the pot balance in base units, exactly", async () => {
    const rpc = reader(
      account(stateData(), abi.clusters.devnet.programId),
      account(tokenData(config.mint, config.pot, U64_MAX), abi.programs.token2022Program),
    );
    expect(await readPot(rpc, config)).toEqual({
      initialized: true,
      lastPaidDay: 20430n,
      resultKey: abi.clusters.devnet.initialResultKey,
      balance: U64_MAX,
      potTokenAccountExists: true,
    });
  });

  test("a missing State or pot ATA reads as not initialized or empty", async () => {
    expect(await readPot(reader(null, null), config)).toEqual({
      initialized: false,
      lastPaidDay: null,
      resultKey: null,
      balance: 0n,
      potTokenAccountExists: false,
    });
  });

  test("refuses a State not owned by the program and an ATA of another mint or owner", async () => {
    const goodAta = account(tokenData(config.mint, config.pot, 5n), abi.programs.token2022Program);
    await expect(readPot(reader(account(stateData(), abi.programs.systemProgram), goodAta), config)).rejects.toThrow("State");
    const state = account(stateData(), abi.clusters.devnet.programId);
    const otherMint = account(tokenData(config.coldKey, config.pot, 5n), abi.programs.token2022Program);
    await expect(readPot(reader(state, otherMint), config)).rejects.toThrow("mint");
    const otherOwner = account(tokenData(config.mint, config.coldKey, 5n), abi.programs.token2022Program);
    await expect(readPot(reader(state, otherOwner), config)).rejects.toThrow("owner");
    const legacyToken = account(tokenData(config.mint, config.pot, 5n), "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
    await expect(readPot(reader(state, legacyToken), config)).rejects.toThrow("Token-2022");
  });
});
