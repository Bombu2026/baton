import type { Address } from "./address";
import { describeTransactionError, type TransactionFailure } from "./errors";
import { RpcError, type RpcClient, type SignatureStatus } from "./rpc";
import { isFullySigned, transactionId, transactionToBase64, type Transaction } from "./transaction";

export type SendOutcome =
  | { readonly status: "confirmed"; readonly signature: string; readonly slot: number }
  | { readonly status: "failed"; readonly signature: string; readonly failure: TransactionFailure }
  | { readonly status: "expired"; readonly signature: string };

export type SendContext = { readonly lastValidBlockHeight: number; readonly programId: Address };
export type SendOptions = {
  readonly pollIntervalMs?: number;
  readonly finalPolls?: number;
  readonly sleep?: (ms: number) => Promise<void>;
};

const PREFLIGHT_FAILURE = -32002;
const KEEP_GOING = new Set(["AlreadyProcessed", "BlockhashNotFound"]);

type Submit = { readonly ok: true } | { readonly ok: false; readonly err: unknown };

// sendTransaction with preflight. A preflight that finds the transaction already processed,
// or does not see the blockhash yet, is not a failure: the status poll decides. Any other
// preflight error (a program error included) is final. Transport errors are retried by the
// RPC client and then propagate.
async function submit(rpc: RpcClient, wire: string): Promise<Submit> {
  try {
    await rpc.sendTransaction(wire);
    return { ok: true };
  } catch (error: unknown) {
    if (!(error instanceof RpcError) || error.kind !== "rpc" || error.code !== PREFLIGHT_FAILURE) throw error;
    const data = error.data;
    const err = typeof data === "object" && data !== null && "err" in data ? data.err : error.message;
    return typeof err === "string" && KEEP_GOING.has(err) ? { ok: true } : { ok: false, err };
  }
}

const isConfirmed = (status: SignatureStatus): boolean =>
  status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized";

// Sends the same signed bytes every `pollIntervalMs` while the confirmed block height is at or
// below `lastValidBlockHeight`, and polls the status in between. Once past that height, one last
// lookup with searchTransactionHistory decides between confirmed and expired. After "expired"
// the caller rebuilds and re-signs with a fresh blockhash; this function never does.
export async function sendAndConfirm(
  rpc: RpcClient,
  tx: Transaction,
  context: SendContext,
  options: SendOptions = {},
): Promise<SendOutcome> {
  if (!isFullySigned(tx)) throw new Error("sendAndConfirm: transaction not fully signed");
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const pollIntervalMs = options.pollIntervalMs ?? 2000;
  const signature = transactionId(tx);
  const wire = transactionToBase64(tx);
  const failed = (err: unknown): SendOutcome => ({
    status: "failed",
    signature,
    failure: describeTransactionError(err, tx.message, context.programId),
  });
  const settle = (status: SignatureStatus | null): SendOutcome | undefined => {
    if (status === null) return undefined;
    if (status.err !== null) return failed(status.err);
    return isConfirmed(status) ? { status: "confirmed", signature, slot: status.slot } : undefined;
  };
  const statusOf = async (history: boolean): Promise<SignatureStatus | null> =>
    (await rpc.getSignatureStatuses([signature], history))[0] ?? null;

  for (;;) {
    if ((await rpc.getBlockHeight()) > context.lastValidBlockHeight) break;
    const sent = await submit(rpc, wire);
    if (!sent.ok) return failed(sent.err);
    const done = settle(await statusOf(false));
    if (done !== undefined) return done;
    await sleep(pollIntervalMs);
  }
  // Past expiry. A transaction already in a block may still reach confirmed: poll a little.
  for (let n = 0; n <= (options.finalPolls ?? 10); n++) {
    const status = await statusOf(true);
    const done = settle(status);
    if (done !== undefined) return done;
    if (status === null) break;
    await sleep(pollIntervalMs);
  }
  return { status: "expired", signature };
}
