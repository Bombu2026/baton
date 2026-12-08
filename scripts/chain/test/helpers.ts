import {
  addressFromBase58,
  clusterConfig,
  compileLegacyMessage,
  createRpcClient,
  createTransaction,
  customClusterConfig,
  setComputeUnitLimitInstruction,
  signerFromSecretKey,
  signTransaction,
  type ClusterConfig,
  type RpcClient,
  type Signer,
} from "@baton/chain";
import { concatBytes } from "@baton/engine";
import type { ArweaveReport } from "../../../packages/verifier/src/cli-arweave";
import { closingTime, PAYOUT_DELAY_SECONDS } from "../lib/window";
import type { FakeChain } from "./fake-chain";

// 2026-12-07, the day the contract tests use.
export const DAY = 20794n;
export const WINDOW_OPEN = closingTime(DAY) + PAYOUT_DELAY_SECONDS;
export const DIGEST = "ab".repeat(32);

// A fresh Solana keypair, created in memory for one test. Never written anywhere.
export async function newSecret(): Promise<Uint8Array> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return concatBytes(pkcs8.slice(-32), publicKey);
}

export async function newSigner(): Promise<Signer> {
  return signerFromSecretKey(await newSecret());
}

export type TestKeys = { readonly result: Signer; readonly cold: Signer; readonly deployer: Signer; readonly config: ClusterConfig };

// The devnet program id and mint, with result and cold keys made for the test.
export async function testKeys(): Promise<TestKeys> {
  const [result, cold, deployer] = await Promise.all([newSigner(), newSigner(), newSigner()]);
  const devnet = clusterConfig("devnet");
  const config = customClusterConfig(
    { programId: devnet.programId, mint: devnet.mint, initialResultKey: result!.address, coldKey: cold!.address },
    "test",
  );
  return { result: result!, cold: cold!, deployer: deployer!, config };
}

export type ReportFields = {
  readonly day?: number;
  readonly wallet?: string | null;
  readonly complete?: boolean;
  readonly sourceComplete?: boolean;
  readonly network?: string;
  readonly digest?: string;
  /** What the verifier prints with --links DIR: no network, no source. */
  readonly files?: boolean;
  /** The fixed report of a day over 10,000 items: no winner, nobody paid. */
  readonly saturated?: boolean;
};

// What `bun packages/verifier/src/cli.ts --arweave` prints, typed by the verifier itself: the
// type checker fails here if the verifier output changes shape.
export function arweaveReport(fields: ReportFields = {}): ArweaveReport {
  const wallet = fields.wallet === undefined ? null : fields.wallet;
  const run = { id: "c".repeat(64), height: 1_800_000, player: "GuestKey111111111111111111111111111111111111", score: 4200, stateHash: "d".repeat(64) };
  return {
    day: fields.day ?? Number(DAY),
    network: "devnet",
    game: "pass-the-baton",
    winner: { ...run, wallet },
    payable: wallet === null ? null : { ...run, wallet },
    complete: fields.complete ?? true,
    ranking: [{ ...run, wallet }],
    rejected: [],
    unchecked: [],
    skipped: [],
    replays: 1,
    links: { accepted: [], rejected: [], ignored: [] },
    source: { complete: fields.sourceComplete ?? true, gateways: [], rejected: [], disagreements: [] },
    digest: fields.digest ?? DIGEST,
    ...(fields.saturated === true ? SATURATED : {}),
  };
}

const SATURATED = {
  blocked: "saturated",
  winner: null,
  payable: null,
  complete: false,
  ranking: [],
  replays: 0,
  source: { complete: false, saturated: true, gateways: [], rejected: [], disagreements: [], contested: [] },
} as const;

// `network` may be set to a value the verifier never prints, to test the refusal.
export function reportBytes(fields: ReportFields = {}): Uint8Array {
  const full = { ...arweaveReport(fields), ...(fields.network === undefined ? {} : { network: fields.network }) };
  const { network: _network, source: _source, ...files } = full;
  const report = fields.files === true ? files : full;
  return new TextEncoder().encode(`${JSON.stringify(report, null, 2)}\n`);
}

export type SleepLog = { readonly sleep: (ms: number) => Promise<void>; readonly delays: readonly number[] };

export function recordingSleep(): SleepLog {
  const delays: number[] = [];
  return { sleep: async (ms: number) => void delays.push(ms), delays };
}

export function rpcOf(chain: FakeChain, sleep: (ms: number) => Promise<void>): RpcClient {
  return createRpcClient({ url: "http://127.0.0.1:8899", fetch: chain.fetch, sleep, random: () => 0.5 });
}

// `count` transactions that list State as a read-only key and do nothing: anyone can send them.
export async function touchState(chain: FakeChain, count: number): Promise<void> {
  const payer = await newSigner();
  const { blockhash } = await rpcOf(chain, recordingSleep().sleep).getLatestBlockhash();
  for (let i = 0; i < count; i++) {
    const noop = { ...setComputeUnitLimitInstruction(200_000 + i), accounts: [{ address: chain.config.state, signer: false, writable: false }] };
    const tx = await signTransaction(createTransaction(compileLegacyMessage(payer.address, [noop], addressFromBase58(blockhash))), [payer]);
    const failure = await chain.land(tx);
    if (failure !== null) throw new Error(`touchState: ${JSON.stringify(failure)}`);
  }
}
