import { addressFromBase58 } from "../src/address";
import type { Instruction } from "../src/message";
import vectorsJson from "../vectors/rust-vectors.json";

export type VectorMeta = { readonly address: string; readonly signer: boolean; readonly writable: boolean };
export type VectorInstruction = {
  readonly programId: string;
  readonly accounts: readonly VectorMeta[];
  readonly data: string;
};
export type MessageCase = {
  readonly label: string;
  readonly payer: string;
  readonly recentBlockhash: string;
  readonly instructions: readonly VectorInstruction[];
  readonly header: readonly [number, number, number];
  readonly accountKeys: readonly string[];
  readonly message: string;
  readonly signerSeeds?: readonly string[];
  readonly signerAddresses?: readonly string[];
  readonly partiallySigned?: string;
  readonly transaction?: string;
  readonly signature?: string;
};
export type ClusterCase = {
  readonly cluster: "test" | "devnet" | "mainnet";
  readonly kind: "init" | "pay" | "rotate";
  readonly day?: number;
  readonly memoHex?: string;
  readonly winner?: string;
  readonly computeUnitLimit?: number;
  readonly computeUnitPrice?: number;
  readonly feePayer?: "coldKey" | "newResultKey";
  readonly newResultKey?: string;
  readonly case: MessageCase;
};
export type PdaFind = {
  readonly label: string;
  readonly seeds: readonly string[];
  readonly programId: string;
  readonly address: string;
  readonly bump: number;
};
export type PdaCreate = {
  readonly label: string;
  readonly seeds: readonly string[];
  readonly programId: string;
  readonly result: { readonly address?: string; readonly error?: string };
};
export type RustVectors = {
  readonly curve: readonly { readonly label: string; readonly bytes: string; readonly onCurve: boolean }[];
  readonly pda: {
    readonly find: readonly PdaFind[];
    readonly create: readonly PdaCreate[];
    readonly findNone: readonly { readonly seeds: readonly string[]; readonly programId: string; readonly isNone: boolean }[];
  };
  readonly shortvec: {
    readonly encodings: readonly { readonly value: number; readonly bytes: string }[];
    readonly decodes: readonly { readonly bytes: string; readonly decoded: readonly [number, number] | null }[];
  };
  readonly messages: {
    readonly testCluster: Readonly<Record<"programId" | "mint" | "coldKey" | "state" | "pot" | "potTokenAccount", string>>;
    readonly cases: readonly ClusterCase[];
    readonly generic: readonly MessageCase[];
  };
  readonly transactionErrors: readonly unknown[];
  readonly keypairs: readonly { readonly json: string; readonly address: string }[];
};

// One pay case uses u64::MAX for the day and the price: JSON numbers lose it, so the tests
// take those two values as bigint literals, never from these numbers.
export const vectors = vectorsJson as unknown as RustVectors;

export function hexBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function instructionsOf(c: MessageCase): readonly Instruction[] {
  return c.instructions.map((ix) => ({
    programId: addressFromBase58(ix.programId),
    accounts: ix.accounts.map((m) => ({ address: addressFromBase58(m.address), signer: m.signer, writable: m.writable })),
    data: hexBytes(ix.data),
  }));
}
