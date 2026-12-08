import { ABI_ERRORS } from "./abi";
import { addressEquals, addressToBase58, type Address } from "./address";
import type { LegacyMessage } from "./message";

export type TransactionFailure =
  | {
      readonly kind: "program";
      readonly instructionIndex: number;
      readonly code: number;
      readonly name: string;
      readonly message: string;
    }
  | { readonly kind: "instruction"; readonly instructionIndex: number; readonly programId: string; readonly error: string }
  | { readonly kind: "transaction"; readonly error: string };

export function programErrorName(code: number): string | undefined {
  return ABI_ERRORS.find((e) => e.code === code)?.name;
}

// "DayAlreadyPaid" -> "day already paid". The sentences come from the abi.json names only.
function sentenceOf(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  return value === undefined ? "unknown" : JSON.stringify(value);
}

function instructionFailure(
  index: number,
  detail: unknown,
  message: LegacyMessage,
  programId: Address,
): TransactionFailure {
  const compiled = message.instructions[index];
  const invoked = compiled === undefined ? undefined : message.accountKeys[compiled.programIdIndex];
  const custom = isRecord(detail) && typeof detail.Custom === "number" ? detail.Custom : undefined;
  if (custom !== undefined && invoked !== undefined && addressEquals(invoked, programId)) {
    const name = programErrorName(custom) ?? "Unknown";
    return { kind: "program", instructionIndex: index, code: custom, name, message: sentenceOf(name) };
  }
  return {
    kind: "instruction",
    instructionIndex: index,
    programId: invoked === undefined ? "unknown" : addressToBase58(invoked),
    error: custom !== undefined ? `Custom(${custom})` : textOf(detail),
  };
}

// Reads the `err` of simulateTransaction or getSignatureStatuses (the serde JSON of
// TransactionError). A custom code is a baton_pot error only when the failing instruction
// invokes `programId`: Token-2022 or ATA codes are not mistaken for ours.
export function describeTransactionError(error: unknown, message: LegacyMessage, programId: Address): TransactionFailure {
  const pair = isRecord(error) ? error.InstructionError : undefined;
  if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "number") {
    return instructionFailure(pair[0], pair[1], message, programId);
  }
  return { kind: "transaction", error: textOf(error) };
}

export function formatTransactionFailure(failure: TransactionFailure): string {
  switch (failure.kind) {
    case "program":
      return `baton_pot error ${failure.code} ${failure.name} (${failure.message}) at instruction ${failure.instructionIndex}`;
    case "instruction":
      return `instruction ${failure.instructionIndex} (${failure.programId}) failed: ${failure.error}`;
    case "transaction":
      return `transaction failed: ${failure.error}`;
  }
}
