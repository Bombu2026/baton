import { programErrorName } from "@baton/chain";
import { err, ok, type Result } from "@baton/engine";
import { resolveCluster } from "../../chain/lib/cluster";

// Reads what the local validator recorded for one transaction (getTransaction, jsonParsed):
// the error decoded against abi.json, the compute units, and the memo the Memo CPI wrote.

export type TxSummary = {
  readonly signature: string;
  readonly slot: number;
  readonly ok: boolean;
  readonly failure: string | null;
  readonly computeUnits: number | null;
  /** "PROGRAM UNITS", one per `consumed` line of the logs, in order. */
  readonly consumed: readonly string[];
  /** The text of every MemoSq4 instruction, outer or inner. */
  readonly memos: readonly string[];
  readonly memoLogs: readonly string[];
};

export const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const CONSUMED = /^Program (\w+) consumed (\d+) of \d+ compute units$/;
const CLOCK_UNIX_OFFSET = 32;

type Json = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const programOf = (ix: unknown): string | null => (isRecord(ix) && typeof ix.programId === "string" ? ix.programId : null);

function memosOf(instructions: readonly unknown[]): string[] {
  return instructions.flatMap((ix) => (isRecord(ix) && ix.programId === MEMO_PROGRAM && typeof ix.parsed === "string" ? [ix.parsed] : []));
}

function failureOf(error: unknown, outer: readonly unknown[], programId: string): string | null {
  if (error === null || error === undefined) return null;
  const detail = isRecord(error) ? list(error.InstructionError) : [];
  const [index, inner] = detail;
  if (typeof index !== "number" || !isRecord(inner) || typeof inner.Custom !== "number") return JSON.stringify(error);
  const program = programOf(outer[index]);
  const name = program === programId ? programErrorName(inner.Custom) : undefined;
  return name === undefined ? `${program ?? "unknown"} Custom(${inner.Custom}) at instruction ${index}` : `${name} (${inner.Custom}) at instruction ${index}`;
}

export function summarizeTransaction(signature: string, result: unknown, programId: string): Result<TxSummary, string> {
  if (!isRecord(result) || !isRecord(result.meta) || !isRecord(result.transaction) || !isRecord(result.transaction.message)) {
    return err(`no transaction ${signature}`);
  }
  const { meta } = result;
  const outer = list(result.transaction.message.instructions);
  const inner = list(meta.innerInstructions).flatMap((group) => (isRecord(group) ? list(group.instructions) : []));
  const logs = list(meta.logMessages).filter((line): line is string => typeof line === "string");
  const consumed = logs.flatMap((line) => {
    const match = CONSUMED.exec(line);
    return match === null ? [] : [`${match[1]} ${match[2]}`];
  });
  const failure = failureOf(meta.err, outer, programId);
  return ok({
    signature,
    slot: typeof result.slot === "number" ? result.slot : -1,
    ok: failure === null,
    failure,
    computeUnits: typeof meta.computeUnitsConsumed === "number" ? meta.computeUnitsConsumed : null,
    consumed,
    memos: [...memosOf(outer), ...memosOf(inner)],
    memoLogs: logs.filter((line) => line.startsWith("Program log: Memo")),
  });
}

// The Clock sysvar: slot, epoch_start_timestamp, epoch, leader_schedule_epoch, unix_timestamp.
export function clockUnixTimestamp(data: Uint8Array): bigint {
  if (data.length < CLOCK_UNIX_OFFSET + 8) throw new RangeError("the Clock sysvar holds at least 40 bytes");
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigInt64(CLOCK_UNIX_OFFSET, true);
}

// The RPC of the rehearsal: 127.0.0.1:8899 by default, and never a host outside this machine.
export function localRpcUrl(url: string | undefined): Result<string, string> {
  const cluster = resolveCluster("local", url);
  return cluster.ok ? ok(cluster.value.rpcUrl) : err(cluster.error);
}
