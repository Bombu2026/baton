import { utf8 } from "@baton/engine";
import abiJson from "../../../programs/baton_pot/abi.json";
import {
  addressEquals,
  addressFromBase58,
  addressToBase58,
  associatedTokenAddress,
  findProgramAddress,
  type Address,
} from "./address";

// Typed view of programs/baton_pot/abi.json, the single source of the program interface.
// The Rust test abi_parity.rs keeps that file equal to the program code.
export type AbiField = {
  readonly name: string;
  readonly type: string;
  readonly offset: number;
  readonly size?: number;
  readonly minSize?: number;
  readonly maxSize?: number;
};
export type AbiAccount = {
  readonly name: string;
  readonly signer: boolean;
  readonly writable: boolean;
  readonly address: string | null;
};
export type AbiInstruction = {
  readonly name: string;
  readonly discriminator: number;
  readonly data: { readonly minLen: number; readonly maxLen: number; readonly fields: readonly AbiField[] };
  readonly accounts: readonly AbiAccount[];
};
export type AbiError = { readonly code: number; readonly name: string };

export const ABI_INSTRUCTIONS: readonly AbiInstruction[] = abiJson.instructions;
export const ABI_ERRORS: readonly AbiError[] = abiJson.errors;
export const STATE_LAYOUT: { readonly size: number; readonly fields: readonly (AbiField & { readonly value?: number })[] } =
  abiJson.accounts.state;
export const MINT_DECIMALS: number = abiJson.mintDecimals;

export const PROGRAM_IDS = {
  token2022Program: addressFromBase58(abiJson.programs.token2022Program),
  memoProgram: addressFromBase58(abiJson.programs.memoProgram),
  systemProgram: addressFromBase58(abiJson.programs.systemProgram),
  associatedTokenProgram: addressFromBase58(abiJson.programs.associatedTokenProgram),
  // Not part of the program ABI: the transaction prefix only. Checked against the Rust vectors.
  computeBudgetProgram: addressFromBase58("ComputeBudget111111111111111111111111111111"),
} as const;

export type Cluster = keyof typeof abiJson.clusters;
export type ClusterKeys = {
  readonly programId: Address;
  readonly mint: Address;
  readonly initialResultKey: Address;
  readonly coldKey: Address;
};
export type ClusterConfig = ClusterKeys & {
  readonly name: string;
  readonly placeholderKeys: boolean;
  readonly state: Address;
  readonly stateBump: number;
  readonly pot: Address;
  readonly potBump: number;
  readonly potTokenAccount: Address;
};

const seedOf = (pda: { readonly seeds: readonly { readonly utf8: string }[] }): Uint8Array[] => pda.seeds.map((s) => utf8(s.utf8));

// Derives `state`, `pot` and the pot ATA as abi.json describes them. For tests and for a local
// validator, where the program id and keys differ from the two engraved clusters.
export function customClusterConfig(keys: ClusterKeys, name = "custom", placeholderKeys = false): ClusterConfig {
  const state = findProgramAddress(seedOf(abiJson.pdas.state), keys.programId);
  const pot = findProgramAddress(seedOf(abiJson.pdas.pot), keys.programId);
  const potTokenAccount = associatedTokenAddress(pot.address, keys.mint, PROGRAM_IDS.token2022Program);
  return {
    ...keys,
    name,
    placeholderKeys,
    state: state.address,
    stateBump: state.bump,
    pot: pot.address,
    potBump: pot.bump,
    potTokenAccount: potTokenAccount.address,
  };
}

// The engraved cluster. Throws if a derived address disagrees with the one written in abi.json.
export function clusterConfig(cluster: Cluster): ClusterConfig {
  const entry = abiJson.clusters[cluster];
  const config = customClusterConfig(
    {
      programId: addressFromBase58(entry.programId),
      mint: addressFromBase58(entry.mint),
      initialResultKey: addressFromBase58(entry.initialResultKey),
      coldKey: addressFromBase58(entry.coldKey),
    },
    cluster,
    entry.placeholderKeys,
  );
  const checks: readonly [Address, string][] = [
    [config.state, entry.state.address],
    [config.pot, entry.pot.address],
    [config.potTokenAccount, entry.potTokenAccount],
  ];
  for (const [derived, written] of checks) {
    if (!addressEquals(derived, addressFromBase58(written))) {
      throw new Error(`abi.json ${cluster}: ${written} differs from the derived ${addressToBase58(derived)}`);
    }
  }
  if (config.stateBump !== entry.state.bump || config.potBump !== entry.pot.bump) {
    throw new Error(`abi.json ${cluster}: bump differs from the derivation`);
  }
  return config;
}
