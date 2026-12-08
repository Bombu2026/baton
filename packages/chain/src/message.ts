import { concatBytes, err, ok, type Result } from "@baton/engine";
import { ADDRESS_BYTES, addressToBase58, type Address } from "./address";
import { decodeCompactU16, encodeCompactU16 } from "./shortvec";

export type AccountMeta = { readonly address: Address; readonly signer: boolean; readonly writable: boolean };
export type Instruction = {
  readonly programId: Address;
  readonly accounts: readonly AccountMeta[];
  readonly data: Uint8Array;
};
export type MessageHeader = {
  readonly numRequiredSignatures: number;
  readonly numReadonlySignedAccounts: number;
  readonly numReadonlyUnsignedAccounts: number;
};
export type CompiledInstruction = {
  readonly programIdIndex: number;
  readonly accountIndexes: readonly number[];
  readonly data: Uint8Array;
};
export type LegacyMessage = {
  readonly header: MessageHeader;
  readonly accountKeys: readonly Address[];
  readonly recentBlockhash: Uint8Array;
  readonly instructions: readonly CompiledInstruction[];
};
export type MessageDecodeError = "truncated" | "versioned" | "invalid-length" | "index-out-of-range" | "trailing-bytes";

const MAX_ACCOUNT_KEYS = 256;
const VERSION_PREFIX_MASK = 0x80;

type KeyFlags = { readonly address: Address; readonly signer: boolean; readonly writable: boolean };

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < a.length && i < b.length; i++) {
    if (a[i] !== b[i]) return a[i]! - b[i]!;
  }
  return a.length - b.length;
}

// Union of the flags per key, as solana-message `CompiledKeys::compile`. The payer is forced
// to signer and writable. Program ids enter as plain read-only keys.
function collectKeys(payer: Address, instructions: readonly Instruction[]): readonly KeyFlags[] {
  const byKey = new Map<string, KeyFlags>();
  const merge = (address: Address, signer: boolean, writable: boolean): void => {
    const id = addressToBase58(address);
    const previous = byKey.get(id);
    byKey.set(id, {
      address,
      signer: signer || (previous?.signer ?? false),
      writable: writable || (previous?.writable ?? false),
    });
  };
  for (const ix of instructions) {
    merge(ix.programId, false, false);
    for (const meta of ix.accounts) merge(meta.address, meta.signer, meta.writable);
  }
  merge(payer, true, true);
  return [...byKey.values()];
}

// Legacy key order: payer, then writable signers, read-only signers, writable non-signers and
// read-only non-signers, each group sorted by the 32 bytes of the key (Rust BTreeMap order).
export function compileLegacyMessage(
  payer: Address,
  instructions: readonly Instruction[],
  recentBlockhash: Uint8Array,
): LegacyMessage {
  if (recentBlockhash.length !== ADDRESS_BYTES) throw new RangeError("recentBlockhash must be 32 bytes");
  const payerId = addressToBase58(payer);
  const others = collectKeys(payer, instructions)
    .filter((k) => addressToBase58(k.address) !== payerId)
    .sort((a, b) => compareBytes(a.address, b.address));
  const group = (signer: boolean, writable: boolean): readonly Address[] =>
    others.filter((k) => k.signer === signer && k.writable === writable).map((k) => k.address);
  const readonlySigners = group(true, false);
  const readonlyUnsigned = group(false, false);
  const accountKeys = [payer, ...group(true, true), ...readonlySigners, ...group(false, true), ...readonlyUnsigned];
  if (accountKeys.length > MAX_ACCOUNT_KEYS) throw new RangeError("account index overflow: more than 256 keys");
  const ids = accountKeys.map(addressToBase58);
  const indexOf = (address: Address): number => ids.indexOf(addressToBase58(address));
  return {
    header: {
      numRequiredSignatures: 1 + group(true, true).length + readonlySigners.length,
      numReadonlySignedAccounts: readonlySigners.length,
      numReadonlyUnsignedAccounts: readonlyUnsigned.length,
    },
    accountKeys,
    recentBlockhash: new Uint8Array(recentBlockhash),
    instructions: instructions.map((ix) => ({
      programIdIndex: indexOf(ix.programId),
      accountIndexes: ix.accounts.map((meta) => indexOf(meta.address)),
      data: new Uint8Array(ix.data),
    })),
  };
}

function lengthPrefixed(bytes: Uint8Array): Uint8Array {
  return concatBytes(encodeCompactU16(bytes.length), bytes);
}

export function serializeMessage(message: LegacyMessage): Uint8Array {
  const { header } = message;
  return concatBytes(
    new Uint8Array([header.numRequiredSignatures, header.numReadonlySignedAccounts, header.numReadonlyUnsignedAccounts]),
    encodeCompactU16(message.accountKeys.length),
    ...message.accountKeys,
    message.recentBlockhash,
    encodeCompactU16(message.instructions.length),
    ...message.instructions.map((ix) =>
      concatBytes(new Uint8Array([ix.programIdIndex]), lengthPrefixed(new Uint8Array(ix.accountIndexes)), lengthPrefixed(ix.data)),
    ),
  );
}

type Cursor = { readonly bytes: Uint8Array; offset: number };

function readLength(cursor: Cursor): number | undefined {
  const decoded = decodeCompactU16(cursor.bytes, cursor.offset);
  if (!decoded.ok) return undefined;
  cursor.offset += decoded.value.size;
  return decoded.value.value;
}

function readBytes(cursor: Cursor, length: number): Uint8Array | undefined {
  if (cursor.offset + length > cursor.bytes.length) return undefined;
  const out = cursor.bytes.slice(cursor.offset, cursor.offset + length);
  cursor.offset += length;
  return out;
}

function readInstruction(cursor: Cursor, keyCount: number): CompiledInstruction | MessageDecodeError {
  const head = readBytes(cursor, 1);
  const accountCount = head === undefined ? undefined : readLength(cursor);
  const accounts = accountCount === undefined ? undefined : readBytes(cursor, accountCount);
  const dataLength = accounts === undefined ? undefined : readLength(cursor);
  const data = dataLength === undefined ? undefined : readBytes(cursor, dataLength);
  if (head === undefined || accounts === undefined || data === undefined) return "truncated";
  if (head[0]! >= keyCount || accounts.some((i) => i >= keyCount)) return "index-out-of-range";
  return { programIdIndex: head[0]!, accountIndexes: [...accounts], data };
}

// Reads one legacy message starting at `offset`. Returns the message and the offset after it.
export function readMessage(
  bytes: Uint8Array,
  offset: number,
): Result<{ readonly message: LegacyMessage; readonly end: number }, MessageDecodeError> {
  const cursor: Cursor = { bytes, offset };
  const header = readBytes(cursor, 3);
  if (header === undefined) return err("truncated");
  if ((header[0]! & VERSION_PREFIX_MASK) !== 0) return err("versioned");
  const keyCount = readLength(cursor);
  if (keyCount === undefined) return err("truncated");
  const accountKeys: Address[] = [];
  for (let i = 0; i < keyCount; i++) {
    const key = readBytes(cursor, ADDRESS_BYTES);
    if (key === undefined) return err("truncated");
    accountKeys.push(key);
  }
  const recentBlockhash = readBytes(cursor, ADDRESS_BYTES);
  const instructionCount = recentBlockhash === undefined ? undefined : readLength(cursor);
  if (recentBlockhash === undefined || instructionCount === undefined) return err("truncated");
  // Agave sanitize rules: a writable payer signs, and the read-only groups fit in the keys.
  if (header[0]! > keyCount || header[1]! >= header[0]! || header[2]! > keyCount - header[0]!) {
    return err("invalid-length");
  }
  const instructions: CompiledInstruction[] = [];
  for (let i = 0; i < instructionCount; i++) {
    const ix = readInstruction(cursor, keyCount);
    if (typeof ix === "string") return err(ix);
    instructions.push(ix);
  }
  const message: LegacyMessage = {
    header: { numRequiredSignatures: header[0]!, numReadonlySignedAccounts: header[1]!, numReadonlyUnsignedAccounts: header[2]! },
    accountKeys,
    recentBlockhash,
    instructions,
  };
  return ok({ message, end: cursor.offset });
}

export function deserializeMessage(bytes: Uint8Array): Result<LegacyMessage, MessageDecodeError> {
  const read = readMessage(bytes, 0);
  if (!read.ok) return read;
  if (read.value.end !== bytes.length) return err("trailing-bytes");
  return ok(read.value.message);
}
