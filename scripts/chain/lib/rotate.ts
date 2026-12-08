import {
  ABI_INSTRUCTIONS,
  addressEquals,
  addressToBase58,
  buildRotateTransaction,
  formatTransactionFailure,
  isExpectedRotateTransaction,
  readPot,
  requiredSigners,
  sendAndConfirm,
  signTransaction,
  transactionFromBase64,
  transactionToBase64,
  verifyTransactionSignatures,
  type Address,
  type ClusterConfig,
  type LatestBlockhash,
  type RotateFeePayer,
  type RpcClient,
  type Signer,
  type Transaction,
} from "@baton/chain";
import { err, ok, type Result } from "@baton/engine";
import type { ClusterName } from "./cluster";
import { BLOCKHASH_VALIDITY_BLOCKS, failureText, sendOptions, type SendDeps } from "./submit";

// `rotate` in four steps. Online: a blockhash. Offline on the cold key's machine: the cold key
// signs and prints base64. Offline on the new key's machine: it checks the message is exactly
// the rotation to itself, that the cold key signed, then completes. Online: send. The blockhash
// lives about a minute and there is no durable nonce: the steps must follow each other quickly.

const ROTATE_DISCRIMINATOR = ABI_INSTRUCTIONS.find((i) => i.name === "rotate")?.discriminator;
const KEY_BYTES = 32;

export const rotateBlockhash = (rpc: RpcClient): Promise<LatestBlockhash> => rpc.getLatestBlockhash();

function decode(text: string): Result<Transaction, string> {
  const tx = transactionFromBase64(text.trim());
  return tx.ok ? tx : err(`not a transaction: ${tx.error}`);
}

async function hasValidSignature(tx: Transaction, key: Address): Promise<boolean> {
  const index = requiredSigners(tx).findIndex((k) => addressEquals(k, key));
  return index >= 0 && (await verifyTransactionSignatures(tx))[index] === true;
}

export type SignColdRequest = {
  readonly config: ClusterConfig;
  readonly newResultKey: Address;
  readonly cold: Signer;
  readonly blockhash: string;
  readonly feePayer: RotateFeePayer;
};

export async function signCold(request: SignColdRequest): Promise<Result<string, string>> {
  const { config, cold, newResultKey } = request;
  if (!addressEquals(cold.address, config.coldKey)) return err(`the key given is not the cold key ${addressToBase58(config.coldKey)}`);
  let tx: Transaction;
  try {
    tx = buildRotateTransaction({ config, newResultKey, feePayer: request.feePayer, recentBlockhash: request.blockhash });
  } catch (error: unknown) {
    return err(error instanceof Error ? error.message : "cannot build the rotation");
  }
  return ok(transactionToBase64(await signTransaction(tx, [cold])));
}

export async function signNew(request: { readonly config: ClusterConfig; readonly transaction: string; readonly next: Signer }): Promise<Result<string, string>> {
  const tx = decode(request.transaction);
  if (!tx.ok) return tx;
  if (!isExpectedRotateTransaction(tx.value, request.config, request.next.address)) return err("this is not the rotation of this cluster to this key");
  if (!(await hasValidSignature(tx.value, request.config.coldKey))) return err("the cold key has not signed this transaction");
  return ok(transactionToBase64(await signTransaction(tx.value, [request.next])));
}

function newKeyOf(tx: Transaction, config: ClusterConfig): Address | null {
  const ix = tx.message.instructions[0];
  const program = ix === undefined ? undefined : tx.message.accountKeys[ix.programIdIndex];
  if (ix === undefined || program === undefined || !addressEquals(program, config.programId)) return null;
  if (ix.data[0] !== ROTATE_DISCRIMINATOR || ix.data.length !== 1 + KEY_BYTES) return null;
  return ix.data.slice(1);
}

export type RotateStatus = "rotated" | "already-rotated" | "invalid" | "not-signed" | "simulation-failed" | "send-failed" | "expired";
export type RotateOutput = {
  readonly status: RotateStatus;
  readonly cluster: ClusterName;
  readonly newResultKey: string | null;
  readonly signature: string | null;
  readonly detail: string | null;
};
export type RotateOutcome = { readonly code: 0 | 1; readonly output: RotateOutput };

export async function sendRotate(deps: SendDeps, request: { readonly cluster: ClusterName; readonly config: ClusterConfig; readonly transaction: string }): Promise<RotateOutcome> {
  const { config } = request;
  const done = (status: RotateStatus, fields: Partial<Omit<RotateOutput, "status" | "cluster">> = {}): RotateOutcome => ({
    code: status === "rotated" || status === "already-rotated" ? 0 : 1,
    output: { status, cluster: request.cluster, newResultKey: null, signature: null, detail: null, ...fields },
  });
  const tx = decode(request.transaction);
  if (!tx.ok) return done("invalid", { detail: tx.error });
  const next = newKeyOf(tx.value, config);
  if (next === null || !isExpectedRotateTransaction(tx.value, config, next)) return done("invalid", { detail: "this is not a rotation of this cluster" });
  const newResultKey = addressToBase58(next);
  if (!(await verifyTransactionSignatures(tx.value)).every(Boolean)) return done("not-signed", { newResultKey, detail: "both the cold key and the new key must sign" });
  const { rpc } = deps;
  if ((await readPot(rpc, config)).resultKey === newResultKey) return done("already-rotated", { newResultKey });
  const sim = await rpc.simulateTransaction(transactionToBase64(tx.value));
  if (sim.err !== null) return done("simulation-failed", { newResultKey, detail: failureText(sim.err, tx.value, config.programId) });
  const lastValidBlockHeight = (await rpc.getBlockHeight()) + BLOCKHASH_VALIDITY_BLOCKS;
  const sent = await sendAndConfirm(rpc, tx.value, { lastValidBlockHeight, programId: config.programId }, sendOptions(deps));
  if (sent.status === "failed") return done("send-failed", { newResultKey, signature: sent.signature, detail: formatTransactionFailure(sent.failure) });
  if (sent.status === "expired") return done("expired", { newResultKey, signature: sent.signature, detail: "the blockhash expired: sign again with a new one" });
  const after = await readPot(rpc, config);
  return after.resultKey === newResultKey ? done("rotated", { newResultKey, signature: sent.signature }) : done("send-failed", { newResultKey, signature: sent.signature, detail: "State does not hold the new key" });
}
