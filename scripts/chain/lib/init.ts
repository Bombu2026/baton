import {
  addressToBase58,
  buildInitTransaction,
  formatTransactionFailure,
  readPot,
  sendAndConfirm,
  signTransaction,
  transactionToBase64,
  type ClusterConfig,
  type Signer,
} from "@baton/chain";
import type { ClusterName } from "./cluster";
import { failureText, sendOptions, type SendDeps } from "./submit";

export type InitStatus = "initialized" | "already-initialized" | "dry-run" | "simulation-failed" | "send-failed" | "expired";
export type InitOutput = {
  readonly status: InitStatus;
  readonly cluster: ClusterName;
  readonly state: string;
  readonly signature: string | null;
  readonly detail: string | null;
};
export type InitOutcome = { readonly code: 0 | 1; readonly output: InitOutput };
export type InitRequest = {
  readonly cluster: ClusterName;
  readonly config: ClusterConfig;
  readonly payer: Signer;
  readonly dryRun: boolean;
  readonly maxBuilds: number;
};

const SETTLED: ReadonlySet<InitStatus> = new Set(["initialized", "already-initialized", "dry-run"]);

// Creates State once, with the result key engraved in the program. Anyone may pay for it; the
// deployer does. A second init is refused by the program, so a State already there ends here.
export async function runInit(deps: SendDeps, request: InitRequest): Promise<InitOutcome> {
  const { rpc } = deps;
  const { config } = request;
  const done = (status: InitStatus, signature: string | null = null, detail: string | null = null): InitOutcome => ({
    code: SETTLED.has(status) ? 0 : 1,
    output: { status, cluster: request.cluster, state: addressToBase58(config.state), signature, detail },
  });
  const initialized = async (): Promise<boolean> => (await readPot(rpc, config)).initialized;
  let lastSignature: string | null = null;
  for (let attempt = 0; attempt < request.maxBuilds; attempt++) {
    if (await initialized()) return done("already-initialized", lastSignature);
    const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash();
    const tx = await signTransaction(buildInitTransaction({ config, payer: request.payer.address, recentBlockhash: blockhash }), [request.payer]);
    const sim = await rpc.simulateTransaction(transactionToBase64(tx));
    if (sim.err !== null) return (await initialized()) ? done("already-initialized") : done("simulation-failed", null, failureText(sim.err, tx, config.programId));
    if (request.dryRun) return done("dry-run");
    const sent = await sendAndConfirm(rpc, tx, { lastValidBlockHeight, programId: config.programId }, sendOptions(deps));
    if (sent.status === "confirmed") return done("initialized", sent.signature);
    if (sent.status === "failed") return (await initialized()) ? done("already-initialized") : done("send-failed", sent.signature, formatTransactionFailure(sent.failure));
    lastSignature = sent.signature;
  }
  return (await initialized()) ? done("already-initialized", lastSignature) : done("expired", lastSignature);
}
