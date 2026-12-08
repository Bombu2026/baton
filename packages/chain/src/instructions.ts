import { concatBytes } from "@baton/engine";
import { ABI_INSTRUCTIONS, PROGRAM_IDS, type AbiAccount, type AbiField, type ClusterConfig } from "./abi";
import { ADDRESS_BYTES, associatedTokenAddress, type Address } from "./address";
import type { AccountMeta, Instruction } from "./message";

type FieldValue = bigint | Uint8Array;
type ProgramName = "init" | "pay" | "rotate";

const U32_MAX = 0xffffffff;
const U64_MAX = (1n << 64n) - 1n;
const SET_COMPUTE_UNIT_LIMIT = 2;
const SET_COMPUTE_UNIT_PRICE = 3;
const CREATE_IDEMPOTENT = 1;

export function u64le(value: bigint): Uint8Array {
  if (value < 0n || value > U64_MAX) throw new RangeError(`u64: ${value} out of range`);
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, value, true);
  return out;
}

function u32le(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > U32_MAX) throw new RangeError(`u32: ${value} out of range`);
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, true);
  return out;
}

function encodeField(field: AbiField, discriminator: number, value: FieldValue | undefined): Uint8Array {
  if (field.type === "u8" && field.name === "discriminator") return new Uint8Array([discriminator]);
  if (field.type === "u64le" && typeof value === "bigint") return u64le(value);
  if (field.type === "pubkey" && value instanceof Uint8Array && value.length === ADDRESS_BYTES) return value;
  if (field.type === "bytes" && value instanceof Uint8Array) {
    if (value.length < (field.minSize ?? 0) || value.length > (field.maxSize ?? Infinity)) {
      throw new RangeError(`${field.name}: ${value.length} bytes, outside [${field.minSize}, ${field.maxSize}]`);
    }
    return value;
  }
  throw new TypeError(`field ${field.name} (${field.type}): missing or wrong value`);
}

const CLUSTER_SOURCES = ["programId", "mint", "coldKey", "state", "pot", "potTokenAccount"] as const;
type ClusterSource = (typeof CLUSTER_SOURCES)[number];
const isClusterSource = (source: string): source is ClusterSource => (CLUSTER_SOURCES as readonly string[]).includes(source);
const isProgramSource = (source: string): source is keyof typeof PROGRAM_IDS => source in PROGRAM_IDS;

// abi.json `addressSources`: null and `state.*` come from the caller, `data.*` from a data
// field, anything else names a key of the cluster or of `programs`.
function resolveAccount(
  account: AbiAccount,
  config: ClusterConfig,
  supplied: Readonly<Record<string, Address>>,
  fields: Readonly<Record<string, FieldValue>>,
): AccountMeta {
  const source = account.address;
  let address: Address | FieldValue | undefined;
  if (source === null || source.startsWith("state.")) address = supplied[account.name];
  else if (source.startsWith("data.")) address = fields[source.slice("data.".length)];
  else if (isClusterSource(source)) address = config[source];
  else if (isProgramSource(source)) address = PROGRAM_IDS[source];
  if (!(address instanceof Uint8Array) || address.length !== ADDRESS_BYTES) {
    throw new TypeError(`account ${account.name}: no address for source ${String(source)}`);
  }
  return { address, signer: account.signer, writable: account.writable };
}

function programInstruction(
  config: ClusterConfig,
  name: ProgramName,
  supplied: Readonly<Record<string, Address>>,
  fields: Readonly<Record<string, FieldValue>>,
): Instruction {
  const def = ABI_INSTRUCTIONS.find((ix) => ix.name === name);
  if (def === undefined) throw new Error(`abi.json has no instruction ${name}`);
  const data = concatBytes(...def.data.fields.map((f) => encodeField(f, def.discriminator, fields[f.name])));
  if (data.length < def.data.minLen || data.length > def.data.maxLen) {
    throw new RangeError(`${name}: data of ${data.length} bytes, outside [${def.data.minLen}, ${def.data.maxLen}]`);
  }
  return {
    programId: config.programId,
    accounts: def.accounts.map((a) => resolveAccount(a, config, supplied, fields)),
    data,
  };
}

export function initInstruction(config: ClusterConfig, payer: Address): Instruction {
  return programInstruction(config, "init", { payer }, {});
}

export type PayArgs = {
  readonly resultKey: Address;
  readonly destination: Address;
  readonly day: bigint;
  readonly memo: Uint8Array;
};

export function payInstruction(config: ClusterConfig, args: PayArgs): Instruction {
  return programInstruction(
    config,
    "pay",
    { resultKey: args.resultKey, destination: args.destination },
    { day: args.day, memo: args.memo },
  );
}

export function rotateInstruction(config: ClusterConfig, newResultKey: Address): Instruction {
  return programInstruction(config, "rotate", {}, { newResultKey });
}

// Associated Token Account program, CreateIdempotent: data [1]; payer, ATA, owner, mint,
// System Program, token program.
export function createAssociatedTokenIdempotentInstruction(
  payer: Address,
  owner: Address,
  mint: Address,
  tokenProgram: Address = PROGRAM_IDS.token2022Program,
): Instruction {
  const meta = (address: Address, signer: boolean, writable: boolean): AccountMeta => ({ address, signer, writable });
  const account = associatedTokenAddress(owner, mint, tokenProgram).address;
  return {
    programId: PROGRAM_IDS.associatedTokenProgram,
    accounts: [
      meta(payer, true, true),
      meta(account, false, true),
      meta(owner, false, false),
      meta(mint, false, false),
      meta(PROGRAM_IDS.systemProgram, false, false),
      meta(tokenProgram, false, false),
    ],
    data: new Uint8Array([CREATE_IDEMPOTENT]),
  };
}

export function setComputeUnitLimitInstruction(units: number): Instruction {
  return {
    programId: PROGRAM_IDS.computeBudgetProgram,
    accounts: [],
    data: concatBytes(new Uint8Array([SET_COMPUTE_UNIT_LIMIT]), u32le(units)),
  };
}

export function setComputeUnitPriceInstruction(microLamports: bigint): Instruction {
  return {
    programId: PROGRAM_IDS.computeBudgetProgram,
    accounts: [],
    data: concatBytes(new Uint8Array([SET_COMPUTE_UNIT_PRICE]), u64le(microLamports)),
  };
}
