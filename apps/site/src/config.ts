import { selectNetwork, type NetworkConfig } from './networks';

// Every on-chain value the site shows or reads lives here, for the network chosen at build time
// by VITE_BATON_NETWORK (devnet or mainnet, see networks.ts).

export const NETWORK: NetworkConfig = selectNetwork(import.meta.env.VITE_BATON_NETWORK);

export const BATON_MINT = NETWORK.mint;
export const BATON_DECIMALS = NETWORK.decimals;
export const BATON_TOKEN_PROGRAM = 'Token-2022';
export const TOKEN_2022_PROGRAM_ID = NETWORK.tokenProgram;

/** The pot PDA, owner of the pot's token account: the address donors send to. Null while the pot has no address. */
export const POT_ADDRESS: string | null = NETWORK.potAddress;

/** Public Solana RPC. vite.config.ts writes its origin into `connect-src` of index.html. */
export const RPC_URL = NETWORK.rpcUrl;
export const POT_REFRESH_MS = 60_000;

export const PAYOUT_HOUR_UTC = 2;

/** The outbound links of baton.meme's own navigation, so both sites read as one. */
export const LINKS = {
  lore: 'https://www.baton.meme/#lore',
  generator: 'https://www.baton.meme/generator',
  x: 'https://x.com/baton_meme',
  community: 'https://x.com/i/communities/2030383272841154708',
  dexscreener: 'https://dexscreener.com/solana/cb7zrgplhji3th7htxykeqbxvnjppetvckxuwakbuhxu',
  home: 'https://www.baton.meme/',
} as const;
