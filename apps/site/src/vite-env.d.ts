/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** devnet or mainnet. Unset: devnet while the mainnet pot has no address (networks.ts). */
  readonly VITE_BATON_NETWORK?: string;
  /** 1 lets the dev server publish to Arweave for real. Unset: it publishes nothing (remote/index.ts). */
  readonly VITE_BATON_PUBLISH?: string;
}
