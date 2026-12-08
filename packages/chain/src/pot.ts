import { utf8 } from "@baton/engine";
import { PROGRAM_IDS, type ClusterConfig } from "./abi";
import { addressEquals, addressToBase58, associatedTokenAddress, bytesEqual, parseAddress, type Address } from "./address";
import {
  createAssociatedTokenIdempotentInstruction,
  initInstruction,
  payInstruction,
  rotateInstruction,
  setComputeUnitLimitInstruction,
  setComputeUnitPriceInstruction,
} from "./instructions";
import { compileLegacyMessage, type Instruction } from "./message";
import type { AccountInfo, RpcClient } from "./rpc";
import { encodeCompactU16 } from "./shortvec";
import { decodeState } from "./state";
import { decodeTokenAccount } from "./token";
import { createTransaction, MAX_TRANSACTION_BYTES, type Transaction } from "./transaction";

const SIGNATURE_SLOT_BYTES = 64;

function blockhashBytes(recentBlockhash: string): Uint8Array {
  const parsed = parseAddress(recentBlockhash);
  if (!parsed.ok) throw new TypeError(`not a blockhash (${parsed.error})`);
  return parsed.value;
}

function transactionOf(payer: Address, instructions: readonly Instruction[], recentBlockhash: string): Transaction {
  const tx = createTransaction(compileLegacyMessage(payer, instructions, blockhashBytes(recentBlockhash)));
  const signatures = tx.signatures.length;
  const size = encodeCompactU16(signatures).length + signatures * SIGNATURE_SLOT_BYTES + tx.messageBytes.length;
  if (size > MAX_TRANSACTION_BYTES) throw new RangeError(`transaction of ${size} bytes exceeds ${MAX_TRANSACTION_BYTES}`);
  return tx;
}

export type PayTransactionArgs = {
  readonly config: ClusterConfig;
  readonly resultKey: Address;
  readonly winner: Address;
  readonly day: bigint;
  readonly memo: string;
  readonly recentBlockhash: string;
  readonly computeUnitLimit: number;
  readonly computeUnitPriceMicroLamports: bigint;
};
export type BuiltPay = { readonly transaction: Transaction; readonly destination: Address };

// ComputeBudget limit and price, CreateIdempotent of the winner's Token-2022 ATA, then `pay`.
// The result key is the fee payer, the ATA payer and the only signer. Unsigned.
export function buildPayTransaction(args: PayTransactionArgs): BuiltPay {
  const { config } = args;
  const destination = associatedTokenAddress(args.winner, config.mint).address;
  if (addressEquals(args.winner, config.pot) || addressEquals(destination, config.potTokenAccount)) {
    throw new Error("buildPayTransaction: the winner cannot be the pot");
  }
  const instructions = [
    setComputeUnitLimitInstruction(args.computeUnitLimit),
    setComputeUnitPriceInstruction(args.computeUnitPriceMicroLamports),
    createAssociatedTokenIdempotentInstruction(args.resultKey, args.winner, config.mint),
    payInstruction(config, { resultKey: args.resultKey, destination, day: args.day, memo: utf8(args.memo) }),
  ];
  return { transaction: transactionOf(args.resultKey, instructions, args.recentBlockhash), destination };
}

export type RotateFeePayer = "newResultKey" | "coldKey";
export type RotateTransactionArgs = {
  readonly config: ClusterConfig;
  readonly newResultKey: Address;
  readonly feePayer?: RotateFeePayer;
  readonly recentBlockhash: string;
};

// Two signatures: the cold key and the new result key. Either may be offline: sign with one,
// pass `transactionToBase64`, and the other completes after `isExpectedRotateTransaction`.
// The fee payer defaults to the new result key, which needs SOL anyway to pay each day.
export function buildRotateTransaction(args: RotateTransactionArgs): Transaction {
  const { config, newResultKey } = args;
  if (newResultKey.every((b) => b === 0)) throw new Error("buildRotateTransaction: null key");
  if (addressEquals(newResultKey, config.coldKey)) throw new Error("buildRotateTransaction: the cold key cannot be the result key");
  const payer = (args.feePayer ?? "newResultKey") === "coldKey" ? config.coldKey : newResultKey;
  return transactionOf(payer, [rotateInstruction(config, newResultKey)], args.recentBlockhash);
}

// For the second signer of `rotate`: true only when `tx` is exactly the rotate message this
// cluster and key would build, with the same blockhash and either fee payer.
export function isExpectedRotateTransaction(tx: Transaction, config: ClusterConfig, newResultKey: Address): boolean {
  const payer = tx.message.accountKeys[0];
  if (payer === undefined) return false;
  const feePayer: RotateFeePayer | undefined = addressEquals(payer, newResultKey)
    ? "newResultKey"
    : addressEquals(payer, config.coldKey)
      ? "coldKey"
      : undefined;
  if (feePayer === undefined) return false;
  const expected = buildRotateTransaction({
    config,
    newResultKey,
    feePayer,
    recentBlockhash: addressToBase58(tx.message.recentBlockhash),
  });
  return bytesEqual(expected.messageBytes, tx.messageBytes);
}

export type InitTransactionArgs = {
  readonly config: ClusterConfig;
  readonly payer: Address;
  readonly recentBlockhash: string;
};

export function buildInitTransaction(args: InitTransactionArgs): Transaction {
  return transactionOf(args.payer, [initInstruction(args.config, args.payer)], args.recentBlockhash);
}

export type PotSnapshot = {
  readonly initialized: boolean;
  readonly lastPaidDay: bigint | null;
  readonly resultKey: string | null;
  readonly balance: bigint;
  readonly potTokenAccountExists: boolean;
};

function stateOf(info: AccountInfo | null, config: ClusterConfig): Pick<PotSnapshot, "lastPaidDay" | "resultKey"> {
  if (info === null) return { lastPaidDay: null, resultKey: null };
  if (info.owner !== addressToBase58(config.programId)) throw new Error("readPot: State is not owned by the program");
  const state = decodeState(info.data);
  if (!state.ok) throw new Error(`readPot: State ${state.error}`);
  return { lastPaidDay: state.value.lastPaidDay, resultKey: addressToBase58(state.value.resultKey) };
}

function balanceOf(info: AccountInfo | null, config: ClusterConfig): bigint {
  if (info === null) return 0n;
  if (info.owner !== addressToBase58(PROGRAM_IDS.token2022Program)) throw new Error("readPot: pot ATA is not a Token-2022 account");
  const token = decodeTokenAccount(info.data);
  if (!token.ok) throw new Error(`readPot: pot ATA ${token.error}`);
  if (!addressEquals(token.value.mint, config.mint)) throw new Error("readPot: pot ATA holds another mint");
  if (!addressEquals(token.value.owner, config.pot)) throw new Error("readPot: pot ATA has another owner");
  return token.value.amount;
}

// State and the pot ATA, read at `confirmed` and decoded from their bytes. The balance is in
// base units (6 decimals). Throws when an account exists but is not what the cluster engraves.
export async function readPot(rpc: RpcClient, config: ClusterConfig): Promise<PotSnapshot> {
  const [stateInfo, ataInfo] = await Promise.all([
    rpc.getAccountInfo(addressToBase58(config.state)),
    rpc.getAccountInfo(addressToBase58(config.potTokenAccount)),
  ]);
  return {
    initialized: stateInfo !== null,
    ...stateOf(stateInfo, config),
    balance: balanceOf(ataInfo, config),
    potTokenAccountExists: ataInfo !== null,
  };
}
