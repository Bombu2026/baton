// One entry per Solana cluster the site can run on. Values mirror programs/baton_pot/abi.json
// (networks.test.ts checks them). No import.meta here: vite.config.ts reads this file too.

export type NetworkName = 'devnet' | 'mainnet';

export interface NetworkConfig {
  readonly name: NetworkName;
  /** Public RPC. index.html gets its origin in `connect-src` at build time (see csp.ts). */
  readonly rpcUrl: string;
  readonly mint: string;
  readonly decimals: number;
  readonly tokenProgram: string;
  /**
   * The pot PDA, owner of the pot's token account: the address donors send to (research/plan/wallets.md).
   * Null while the program keys are placeholders. While null, the site makes no network call.
   */
  readonly potAddress: string | null;
  /** The pot program. Its id salts every seed and wallet link. Null while the program keys are placeholders. */
  readonly programId: string | null;
  /** Shown on screen so nobody mistakes test tokens for the real $BATON. Null on mainnet. */
  readonly testBadge: string | null;
}

const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const MINT_DECIMALS = 6;

export const NETWORKS: Readonly<Record<NetworkName, NetworkConfig>> = Object.freeze({
  devnet: Object.freeze({
    name: 'devnet',
    rpcUrl: 'https://api.devnet.solana.com',
    mint: '8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ',
    decimals: MINT_DECIMALS,
    tokenProgram: TOKEN_2022_PROGRAM_ID,
    potAddress: 'AzAi7oP8tnC1Yi3WKDk4XRb3HMttkjYEPh7tAQsmELSB',
    programId: 'BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo',
    testBadge: 'Devnet · test tokens',
  }),
  mainnet: Object.freeze({
    name: 'mainnet',
    rpcUrl: 'https://api.mainnet-beta.solana.com',
    mint: 'Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump',
    decimals: MINT_DECIMALS,
    tokenProgram: TOKEN_2022_PROGRAM_ID,
    potAddress: null,
    programId: null,
    testBadge: null,
  }),
});

/** Devnet until the mainnet pot has an address. */
export const DEFAULT_NETWORK: NetworkName = NETWORKS.mainnet.potAddress === null ? 'devnet' : 'mainnet';

const isNetworkName = (value: string): value is NetworkName => Object.hasOwn(NETWORKS, value);

/** Reads VITE_BATON_NETWORK. Unset or empty gives the default. Anything else throws. */
export function selectNetwork(name: string | undefined): NetworkConfig {
  if (name === undefined || name === '') return NETWORKS[DEFAULT_NETWORK];
  if (!isNetworkName(name)) throw new Error(`Unknown VITE_BATON_NETWORK "${name}": use devnet or mainnet.`);
  return NETWORKS[name];
}
