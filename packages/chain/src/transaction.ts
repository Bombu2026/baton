import { base58Encode, concatBytes, err, ok, type Result } from "@baton/engine";
import { addressEquals, type Address } from "./address";
import { base64Decode, base64Encode } from "./base64";
import { SIGNATURE_BYTES, verifyEd25519, type Signer } from "./keypair";
import { readMessage, serializeMessage, type LegacyMessage, type MessageDecodeError } from "./message";
import { decodeCompactU16, encodeCompactU16 } from "./shortvec";

// Legacy transaction: one 64-byte slot per required signer, in the order of the account keys.
// An empty slot is 64 zero bytes, as in a Rust `Transaction::new_unsigned`.
export type Transaction = {
  readonly signatures: readonly Uint8Array[];
  readonly message: LegacyMessage;
  readonly messageBytes: Uint8Array;
};
export type TransactionDecodeError = MessageDecodeError | "invalid-base64" | "signature-count-mismatch";

export const MAX_TRANSACTION_BYTES = 1232;

export function createTransaction(message: LegacyMessage): Transaction {
  return {
    signatures: Array.from({ length: message.header.numRequiredSignatures }, () => new Uint8Array(SIGNATURE_BYTES)),
    message,
    messageBytes: serializeMessage(message),
  };
}

export function requiredSigners(tx: Transaction): readonly Address[] {
  return tx.message.accountKeys.slice(0, tx.message.header.numRequiredSignatures);
}

const isEmpty = (signature: Uint8Array): boolean => signature.every((b) => b === 0);

export function missingSigners(tx: Transaction): readonly Address[] {
  return requiredSigners(tx).filter((_, i) => isEmpty(tx.signatures[i]!));
}

export function isFullySigned(tx: Transaction): boolean {
  return missingSigners(tx).length === 0;
}

// Returns a new transaction with the signatures of `signers` placed in their slots. Works for a
// partial signature and for the signer who completes it. Other slots are kept as they are.
export async function signTransaction(tx: Transaction, signers: readonly Signer[]): Promise<Transaction> {
  const required = requiredSigners(tx);
  const placed = await Promise.all(
    signers.map(async (signer) => {
      const index = required.findIndex((key) => addressEquals(key, signer.address));
      if (index < 0) throw new Error("signTransaction: not a required signer of this message");
      return { index, signature: await signer.sign(tx.messageBytes) };
    }),
  );
  const signatures = tx.signatures.map((current, i) => placed.find((p) => p.index === i)?.signature ?? current);
  return { ...tx, signatures };
}

// One boolean per slot: true when the slot holds a valid signature of its key.
export async function verifyTransactionSignatures(tx: Transaction): Promise<readonly boolean[]> {
  const required = requiredSigners(tx);
  return Promise.all(tx.signatures.map((signature, i) => verifyEd25519(required[i]!, tx.messageBytes, signature)));
}

export function serializeTransaction(tx: Transaction): Uint8Array {
  return concatBytes(encodeCompactU16(tx.signatures.length), ...tx.signatures, tx.messageBytes);
}

export function deserializeTransaction(bytes: Uint8Array): Result<Transaction, TransactionDecodeError> {
  const count = decodeCompactU16(bytes, 0);
  if (!count.ok) return err("truncated");
  const messageStart = count.value.size + count.value.value * SIGNATURE_BYTES;
  if (messageStart > bytes.length) return err("truncated");
  const read = readMessage(bytes, messageStart);
  if (!read.ok) return read;
  if (read.value.end !== bytes.length) return err("trailing-bytes");
  if (read.value.message.header.numRequiredSignatures !== count.value.value) return err("signature-count-mismatch");
  const signatures = Array.from({ length: count.value.value }, (_, i) =>
    bytes.slice(count.value.size + i * SIGNATURE_BYTES, count.value.size + (i + 1) * SIGNATURE_BYTES),
  );
  return ok({ signatures, message: read.value.message, messageBytes: bytes.slice(messageStart) });
}

export function transactionToBase64(tx: Transaction): string {
  return base64Encode(serializeTransaction(tx));
}

export function transactionFromBase64(text: string): Result<Transaction, TransactionDecodeError> {
  const bytes = base64Decode(text);
  return bytes.ok ? deserializeTransaction(bytes.value) : bytes;
}

// The transaction id: base58 of the fee payer's signature.
export function transactionId(tx: Transaction): string {
  const first = tx.signatures[0];
  if (first === undefined || isEmpty(first)) throw new Error("transactionId: the fee payer has not signed");
  return base58Encode(first);
}
