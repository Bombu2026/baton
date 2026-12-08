import { clusterConfig, type ClusterConfig } from "@baton/chain";
import { err, ok, type Result } from "@baton/engine";

export const CLUSTER_NAMES = ["devnet", "mainnet", "local"] as const;
export type ClusterName = (typeof CLUSTER_NAMES)[number];

export const DEFAULT_RPC_URLS: Readonly<Record<ClusterName, string>> = {
  devnet: "https://api.devnet.solana.com",
  mainnet: "https://api.mainnet-beta.solana.com",
  local: "http://127.0.0.1:8899",
};

const LOCAL_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);

export type ResolvedCluster = {
  readonly name: ClusterName;
  readonly config: ClusterConfig;
  readonly rpcUrl: string;
  readonly arweaveNetwork: "devnet" | "mainnet";
};

export const isClusterName = (value: string): value is ClusterName => (CLUSTER_NAMES as readonly string[]).includes(value);

// `local` is the devnet build of baton_pot on a validator of this machine: its RPC must be
// local. devnet and mainnet take https only. A cluster whose abi.json keys are placeholders
// (mainnet until gate P9) is refused: nothing may run against keys nobody holds.
export function resolveCluster(name: string | undefined, rpc: string | undefined): Result<ResolvedCluster, string> {
  if (name === undefined) return err("--cluster is required: devnet, mainnet or local");
  if (!isClusterName(name)) return err(`--cluster takes devnet, mainnet or local, not ${name}`);
  const rpcUrl = rpc ?? DEFAULT_RPC_URLS[name];
  let url: URL;
  try {
    url = new URL(rpcUrl);
  } catch {
    return err("--rpc is not a URL");
  }
  if (name === "local" && !LOCAL_HOSTS.has(url.hostname)) return err("--cluster local only talks to 127.0.0.1, localhost or [::1]");
  if (name !== "local" && url.protocol !== "https:") return err(`--rpc must be https for ${name}`);
  const config = clusterConfig(name === "mainnet" ? "mainnet" : "devnet");
  if (config.placeholderKeys) return err(`${name}: abi.json still holds placeholder keys, nothing runs on this cluster`);
  return ok({ name, config, rpcUrl, arweaveNetwork: name === "mainnet" ? "mainnet" : "devnet" });
}
