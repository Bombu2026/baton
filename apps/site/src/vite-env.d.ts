/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** devnet or mainnet. Unset: devnet while the mainnet pot has no address (networks.ts). */
  readonly VITE_BATON_NETWORK?: string;
}
