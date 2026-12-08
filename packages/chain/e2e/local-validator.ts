// End-to-end run of the chain client against a LOCAL validator only (127.0.0.1 or localhost).
// Prerequisites (see the report): solana-test-validator with the devnet build of baton_pot at
// its devnet id, the test mint created at its devnet address, the pot ATA funded, SOL airdropped
// to the deployer, result and cold keys. Keys are loaded by path; none is ever printed.
//   BATON_LOCAL_RPC=http://127.0.0.1:18899 bun packages/chain/e2e/local-validator.ts
import { homedir } from "node:os";
import { join } from "node:path";
import {
  addressEquals,
  addressToBase58,
  buildInitTransaction,
  buildPayTransaction,
  buildRotateTransaction,
  clusterConfig,
  createRpcClient,
  formatTransactionFailure,
  isExpectedRotateTransaction,
  loadKeypairFile,
  readPot,
  sendAndConfirm,
  signerFromSecretKey,
  signTransaction,
  transactionFromBase64,
  transactionToBase64,
  type RpcClient,
  type SendOutcome,
  type Signer,
  type Transaction,
} from "@baton/chain";

const SECONDS_PER_DAY = 86400n;
const PAYOUT_DELAY = 7200n;
const SIMULATION_UNITS = 1_400_000;

const say = (line: string): void => void process.stdout.write(`${line}\n`);
const show = (value: unknown): string => JSON.stringify(value, (_, v: unknown) => (typeof v === "bigint" ? `${v}n` : v));

function localUrl(): string {
  const url = process.env.BATON_LOCAL_RPC ?? "http://127.0.0.1:18899";
  const host = new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`refusing a non-local RPC: ${host}`);
  return url;
}

async function ephemeralSigner(): Promise<Signer> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const secret = new Uint8Array([...pkcs8.slice(-32), ...publicKey]);
  const signer = await signerFromSecretKey(secret);
  secret.fill(0);
  pkcs8.fill(0);
  return signer;
}

async function submit(rpc: RpcClient, tx: Transaction, lastValidBlockHeight: number, label: string): Promise<SendOutcome> {
  const outcome = await sendAndConfirm(rpc, tx, { lastValidBlockHeight, programId: clusterConfig("devnet").programId });
  const detail = outcome.status === "failed" ? formatTransactionFailure(outcome.failure) : outcome.signature;
  say(`${label}: ${outcome.status} ${detail}`);
  return outcome;
}

function payableDay(nowSeconds: bigint): bigint {
  return (nowSeconds - PAYOUT_DELAY) / SECONDS_PER_DAY - 1n;
}

async function pay(rpc: RpcClient, result: Signer, winner: Signer, day: bigint, label: string): Promise<SendOutcome> {
  const config = clusterConfig("devnet");
  const args = { config, resultKey: result.address, winner: winner.address, day, memo: `baton/pay/v1 day=${day} e2e` };
  const probe = await rpc.getLatestBlockhash();
  const draft = buildPayTransaction({ ...args, recentBlockhash: probe.blockhash, computeUnitLimit: SIMULATION_UNITS, computeUnitPriceMicroLamports: 0n });
  const accounts = [draft.destination, config.state, config.potTokenAccount].map(addressToBase58);
  const sim = await rpc.simulateTransaction(transactionToBase64(await signTransaction(draft.transaction, [result])), { accounts });
  say(`${label} simulation: err=${show(sim.err)} units=${sim.unitsConsumed} accounts=${sim.accounts.map((a) => (a === null ? "null" : a.data.length)).join(",")}`);
  const units = Math.ceil((sim.unitsConsumed ?? SIMULATION_UNITS) * 1.2);
  const fresh = await rpc.getLatestBlockhash();
  const built = buildPayTransaction({ ...args, recentBlockhash: fresh.blockhash, computeUnitLimit: units, computeUnitPriceMicroLamports: 1n });
  return submit(rpc, await signTransaction(built.transaction, [result]), fresh.lastValidBlockHeight, label);
}

async function rotate(rpc: RpcClient, cold: Signer, next: Signer): Promise<void> {
  const config = clusterConfig("devnet");
  const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash();
  const unsigned = buildRotateTransaction({ config, newResultKey: next.address, feePayer: "coldKey", recentBlockhash: blockhash });
  const wire = transactionToBase64(await signTransaction(unsigned, [cold]));
  const received = transactionFromBase64(wire);
  if (!received.ok) throw new Error(received.error);
  say(`rotate: partially signed base64 of ${wire.length} chars, expected=${isExpectedRotateTransaction(received.value, config, next.address)}`);
  await submit(rpc, await signTransaction(received.value, [next]), lastValidBlockHeight, "rotate");
}

async function main(): Promise<void> {
  const rpc = createRpcClient({ url: localUrl() });
  const config = clusterConfig("devnet");
  const keys = process.env.BATON_DEVNET_KEYS ?? join(homedir(), ".config/solana/baton-devnet");
  const [deployer, result, cold] = await Promise.all(["deployer", "result", "cold"].map((n) => loadKeypairFile(join(keys, `${n}.json`))));
  say(`keys match abi.json: result=${addressEquals(result!.address, config.initialResultKey)} cold=${addressEquals(cold!.address, config.coldKey)}`);
  say(`rent for a 170-byte ATA: ${await rpc.getMinimumBalanceForRentExemption(170)} lamports`);
  say(`pot before: ${show(await readPot(rpc, config))}`);

  const init = await rpc.getLatestBlockhash();
  await submit(rpc, await signTransaction(buildInitTransaction({ config, payer: deployer!.address, recentBlockhash: init.blockhash }), [deployer!]), init.lastValidBlockHeight, "init");
  say(`pot after init: ${show(await readPot(rpc, config))}`);

  const winner = await ephemeralSigner();
  const day = payableDay(BigInt(Math.floor(Date.now() / 1000)));
  await pay(rpc, result!, winner, day, `pay day ${day}`);
  const destination = buildPayTransaction({ config, resultKey: result!.address, winner: winner.address, day, memo: "x", recentBlockhash: init.blockhash, computeUnitLimit: 1, computeUnitPriceMicroLamports: 0n }).destination;
  say(`winner ATA balance: ${show(await rpc.getTokenAccountBalance(addressToBase58(destination)))}`);
  say(`pot after pay: ${show(await readPot(rpc, config))}`);
  await pay(rpc, result!, winner, day, "pay the same day again");

  const next = await ephemeralSigner();
  await rotate(rpc, cold!, next);
  const after = await readPot(rpc, config);
  say(`pot after rotate: resultKey is the new key = ${after.resultKey === addressToBase58(next.address)}`);
  await pay(rpc, result!, winner, day + 1n, "pay with the old result key");
}

await main();
