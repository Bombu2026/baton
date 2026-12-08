import { describe, expect, test } from "bun:test";
import abi from "../../../programs/baton_pot/abi.json";
import { clusterConfig } from "../src/abi";
import { addressFromBase58 } from "../src/address";
import { describeTransactionError, formatTransactionFailure, programErrorName } from "../src/errors";
import { compileLegacyMessage, type LegacyMessage } from "../src/message";
import { instructionsOf, vectors } from "./vectors";

function messageOf(kind: "pay" | "rotate"): LegacyMessage {
  const c = vectors.messages.cases.find((x) => x.cluster === "devnet" && x.kind === kind)!.case;
  return compileLegacyMessage(addressFromBase58(c.payer), instructionsOf(c), addressFromBase58(c.recentBlockhash));
}

const devnet = clusterConfig("devnet");
const [custom12, custom28, invalidData, custom0, blockhash, processed, rent] = vectors.transactionErrors;

describe("program errors", () => {
  test("every abi.json code has its name and a readable sentence", () => {
    for (const { code, name } of abi.errors) {
      expect(programErrorName(code)).toBe(name);
    }
    expect(programErrorName(999)).toBeUndefined();
  });

  test("a custom code of baton_pot decodes to its abi name", () => {
    const failure = describeTransactionError(custom12, messageOf("pay"), devnet.programId);
    expect(failure).toEqual({
      kind: "program",
      instructionIndex: 3,
      code: 12,
      name: "DayAlreadyPaid",
      message: "day already paid",
    });
    expect(formatTransactionFailure(failure)).toBe("baton_pot error 12 DayAlreadyPaid (day already paid) at instruction 3");
  });

  test("rotate failures decode as well", () => {
    const failure = describeTransactionError(custom28, messageOf("rotate"), devnet.programId);
    expect(failure).toMatchObject({ kind: "program", instructionIndex: 0, code: 28, name: "NewResultKeyMismatch" });
  });

  test("a custom code of another program is not read as a baton_pot error", () => {
    const failure = describeTransactionError(custom0, messageOf("pay"), devnet.programId);
    expect(failure).toEqual({
      kind: "instruction",
      instructionIndex: 1,
      programId: "ComputeBudget111111111111111111111111111111",
      error: "Custom(0)",
    });
  });

  test("a built-in instruction error names the program", () => {
    const failure = describeTransactionError(invalidData, messageOf("pay"), devnet.programId);
    expect(failure).toEqual({
      kind: "instruction",
      instructionIndex: 2,
      programId: abi.programs.associatedTokenProgram,
      error: "InvalidAccountData",
    });
    expect(formatTransactionFailure(failure)).toBe(
      `instruction 2 (${abi.programs.associatedTokenProgram}) failed: InvalidAccountData`,
    );
  });

  test("transaction-level errors keep their RPC text", () => {
    expect(describeTransactionError(blockhash, messageOf("pay"), devnet.programId)).toEqual({ kind: "transaction", error: "BlockhashNotFound" });
    expect(describeTransactionError(processed, messageOf("pay"), devnet.programId)).toEqual({ kind: "transaction", error: "AlreadyProcessed" });
    expect(describeTransactionError(rent, messageOf("pay"), devnet.programId)).toEqual({
      kind: "transaction",
      error: '{"InsufficientFundsForRent":{"account_index":2}}',
    });
  });

  test("an instruction index outside the message stays readable", () => {
    const failure = describeTransactionError({ InstructionError: [9, { Custom: 4 }] }, messageOf("pay"), devnet.programId);
    expect(failure).toEqual({ kind: "instruction", instructionIndex: 9, programId: "unknown", error: "Custom(4)" });
  });

  test("an unexpected shape is kept as JSON text", () => {
    expect(describeTransactionError({ Strange: true }, messageOf("pay"), devnet.programId)).toEqual({
      kind: "transaction",
      error: '{"Strange":true}',
    });
    expect(describeTransactionError(undefined, messageOf("pay"), devnet.programId)).toEqual({ kind: "transaction", error: "unknown" });
  });
});
