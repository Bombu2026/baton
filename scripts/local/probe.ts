// Reads and probes the local validator for the rehearsal. 127.0.0.1 only; keys load by path.
//   bun scripts/local/probe.ts snapshot [--winner ADDRESS] [--rpc URL]
//   bun scripts/local/probe.ts tx SIGNATURE... [--rpc URL]
//   bun scripts/local/probe.ts pay --day J --key FILE --winner ADDRESS [--memo TEXT] [--rpc URL]
// `pay` skips every check of scripts/chain/pay.ts and lands the transaction without preflight,
// so the program itself refuses it on the ledger: the refusal gets a signature and a decoded code.
import {
  addressFromBase58,
  addressToBase58,
  associatedTokenAddress,
  base64Decode,
  buildPayTransaction,
  createRpcClient,
  decodeTokenAccount,
  readPot,
  signTransaction,
  transactionToBase64,
  type ClusterConfig,
} from "@baton/chain";
import { parseArgs, parseU64 } from "../chain/lib/args";
import { toJson } from "../chain/lib/cli";
import { resolveCluster } from "../chain/lib/cluster";
import { loadSigner } from "../chain/lib/key";
import { clockUnixTimestamp, summarizeTransaction, type TxSummary } from "./lib/tx";
import { payableDayAt, SECONDS_PER_DAY } from "../chain/lib/window";

const USAGE = [
  "usage: bun scripts/local/probe.ts snapshot [--winner ADDRESS] [--rpc URL]",
  "       bun scripts/local/probe.ts tx SIGNATURE... [--rpc URL]",
  "       bun scripts/local/probe.ts pay --day J --key FILE --winner ADDRESS [--memo TEXT] [--rpc URL]",
].join("\n");
const CLOCK = "SysvarC1ock11111111111111111111111111111111";
const PROBE_UNITS = 400_000;
const POLL_MS = 400;
const POLL_ROUNDS = 75;

type Json = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function caller(url: string): (method: string, params: readonly unknown[]) => Promise<unknown> {
  return async (method, params) => {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const reply: unknown = await response.json();
    if (!isRecord(reply)) throw new Error(`${method}: invalid reply`);
    if (isRecord(reply.error)) throw new Error(`${method}: ${String(reply.error.message)}`);
    return reply.result;
  };
}
type Call = ReturnType<typeof caller>;

async function tokenBalance(call: Call, owner: string, config: ClusterConfig) {
  const tokenAccount = addressToBase58(associatedTokenAddress(addressFromBase58(owner), config.mint).address);
  const info = await call("getAccountInfo", [tokenAccount, { encoding: "base64", commitment: "confirmed" }]);
  const value = isRecord(info) && isRecord(info.value) && Array.isArray(info.value.data) ? base64Decode(String(info.value.data[0])) : null;
  if (value === null || !value.ok) return { owner, tokenAccount, balance: null };
  const token = decodeTokenAccount(value.value);
  return { owner, tokenAccount, balance: token.ok ? token.value.amount : null };
}

async function snapshot(url: string, config: ClusterConfig, winner: string | undefined): Promise<Json> {
  const call = caller(url);
  const rpc = createRpcClient({ url });
  const [pot, clock, slot, signatures] = await Promise.all([
    readPot(rpc, config),
    rpc.getAccountInfo(CLOCK),
    call("getSlot", [{ commitment: "confirmed" }]),
    call("getSignaturesForAddress", [addressToBase58(config.state), { limit: 1000, commitment: "confirmed" }]),
  ]);
  if (clock === null) throw new Error("no Clock sysvar");
  const unix = clockUnixTimestamp(clock.data);
  const list = Array.isArray(signatures) ? signatures.filter(isRecord) : [];
  const resultLamports = pot.resultKey === null ? null : await call("getBalance", [pot.resultKey, { commitment: "confirmed" }]);
  return {
    slot,
    clock: { unix, today: unix / SECONDS_PER_DAY, payableDay: payableDayAt(unix) },
    state: { address: addressToBase58(config.state), initialized: pot.initialized, lastPaidDay: pot.lastPaidDay, resultKey: pot.resultKey },
    resultKeyLamports: isRecord(resultLamports) ? resultLamports.value : null,
    pot: { tokenAccount: addressToBase58(config.potTokenAccount), exists: pot.potTokenAccountExists, balance: pot.balance },
    stateSignatures: {
      total: list.length,
      ok: list.filter((s) => s.err === null).length,
      failed: list.filter((s) => s.err !== null).length,
      list: list.map((s) => String(s.signature)),
    },
    winner: winner === undefined ? null : await tokenBalance(call, winner, config),
  };
}

async function transaction(call: Call, signature: string, config: ClusterConfig): Promise<TxSummary> {
  const options = { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 };
  for (let round = 0; round < POLL_ROUNDS; round++) {
    const result = await call("getTransaction", [signature, options]);
    if (result !== null) {
      const summary = summarizeTransaction(signature, result, addressToBase58(config.programId));
      if (!summary.ok) throw new Error(summary.error);
      return summary.value;
    }
    await sleep(POLL_MS);
  }
  throw new Error(`${signature} did not land`);
}

async function probePay(url: string, config: ClusterConfig, values: ReadonlyMap<string, string>): Promise<Json> {
  const day = parseU64(values.get("--day"), "--day");
  const keyPath = values.get("--key");
  const winner = values.get("--winner");
  if (!day.ok || day.value === null || keyPath === undefined || winner === undefined) throw new RangeError("pay needs --day, --key and --winner");
  const signer = await loadSigner(keyPath);
  const rpc = createRpcClient({ url });
  const { blockhash } = await rpc.getLatestBlockhash();
  const memo = values.get("--memo") ?? `baton/local/probe day=${day.value}`;
  const built = buildPayTransaction({
    config,
    resultKey: signer.address,
    winner: addressFromBase58(winner),
    day: day.value,
    memo,
    recentBlockhash: blockhash,
    computeUnitLimit: PROBE_UNITS,
    computeUnitPriceMicroLamports: 0n,
  });
  const wire = transactionToBase64(await signTransaction(built.transaction, [signer]));
  const call = caller(url);
  const signature = String(await call("sendTransaction", [wire, { encoding: "base64", skipPreflight: true, maxRetries: 5 }]));
  return { probe: "pay", day: day.value, signer: addressToBase58(signer.address), winner, ...(await transaction(call, signature, config)) };
}

async function main(argv: readonly string[]): Promise<number> {
  const args = parseArgs(argv, { values: ["--rpc", "--winner", "--day", "--key", "--memo"], positionals: 64 });
  if (!args.ok) return usage(args.error);
  const [step, ...rest] = args.value.positionals;
  const { values } = args.value;
  const cluster = resolveCluster("local", values.get("--rpc"));
  if (!cluster.ok) return usage(cluster.error);
  const { rpcUrl, config } = cluster.value;
  let output: unknown;
  if (step === "snapshot") output = await snapshot(rpcUrl, config, values.get("--winner"));
  else if (step === "tx" && rest.length > 0) output = await Promise.all(rest.map((s) => transaction(caller(rpcUrl), s, config)));
  else if (step === "pay") output = await probePay(rpcUrl, config, values);
  else return usage("give snapshot, tx SIGNATURE... or pay");
  process.stdout.write(toJson(output));
  return 0;
}

function usage(message: string): number {
  process.stderr.write(`${message}\n${USAGE}\n`);
  return 2;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
