import type { NetworkConfig } from './networks';

// index.html holds this slot in `connect-src`. vite.config.ts fills it with the origins the page may
// reach: the network's RPC, and Arweave once the network has a pot. Nothing else.
export const CONNECT_SLOT = '__BATON_CONNECT_ORIGINS__';

/**
 * Turbo's upload service, then the two gateways the board reads: TURBO_UPLOAD_URL and DEFAULT_GATEWAYS
 * of @baton/storage (config.test.ts checks). Written out because vite.config.ts cannot load that package.
 */
export const ARWEAVE_ORIGINS: readonly string[] = Object.freeze(['https://upload.ardrive.io', 'https://turbo-gateway.com', 'https://arweave.net']);

function httpsOrigin(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') throw new Error(`The page only reaches HTTPS origins: ${url}`);
  return parsed.origin;
}

/** While the network has no pot address, runs stay in the browser: Arweave is out of reach. */
export function connectOrigins(network: NetworkConfig): readonly string[] {
  const rpc = httpsOrigin(network.rpcUrl);
  return network.potAddress === null ? [rpc] : [rpc, ...ARWEAVE_ORIGINS.map(httpsOrigin)];
}

export function withConnectOrigins(html: string, network: NetworkConfig): string {
  const origins = connectOrigins(network);
  const parts = html.split(CONNECT_SLOT);
  if (parts.length !== 2) throw new Error(`index.html must hold ${CONNECT_SLOT} exactly once in its CSP.`);
  return parts.join(origins.join(' '));
}
