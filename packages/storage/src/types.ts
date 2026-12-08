/** The Solana network of the pot the deposits are for. Not the Arweave network: both live on Arweave. */
export type Network = "devnet" | "mainnet";

/** What an item holds: a run (`baton.replay.v1`) or a wallet link (`baton.link.v1`). */
export type DepositKind = "replay" | "link";

export const NETWORKS: readonly Network[] = ["devnet", "mainnet"];
export const DEPOSIT_KINDS: readonly DepositKind[] = ["replay", "link"];

/** The part of `fetch` this package uses. Tests pass a fake; nothing here reaches the network on its own. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export const isNetwork = (value: string): value is Network => (NETWORKS as readonly string[]).includes(value);
