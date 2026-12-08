import {
  describeTransactionError,
  formatTransactionFailure,
  type Address,
  type RpcClient,
  type SendOptions,
  type Transaction,
} from "@baton/chain";

export type SendDeps = {
  readonly rpc: RpcClient;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly pollIntervalMs?: number;
};

export const DEFAULT_MAX_BUILDS = 3;
// A blockhash lives 150 blocks (launch.md §3).
export const BLOCKHASH_VALIDITY_BLOCKS = 150;

export function sendOptions(deps: SendDeps): SendOptions {
  return {
    ...(deps.sleep === undefined ? {} : { sleep: deps.sleep }),
    ...(deps.pollIntervalMs === undefined ? {} : { pollIntervalMs: deps.pollIntervalMs }),
  };
}

// The `err` of a simulation or a signature status, decoded against the baton_pot errors.
export function failureText(err: unknown, tx: Transaction, programId: Address): string {
  return formatTransactionFailure(describeTransactionError(err, tx.message, programId));
}
